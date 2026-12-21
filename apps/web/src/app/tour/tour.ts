import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { INTRODUCTION_VERSION, tourSteps, type TourStep } from '@wegweiser/shared';
import { firstValueFrom, timer } from 'rxjs';

import { SessionStore } from '#/auth/session-store';
import { IntroductionApi } from '#/tour/introduction-api';
import { findAnchor } from '#/tour/tour-anchors';
import { TOUR_ANCHOR_TIMEOUT_MS } from '#/tour/tour-config';

const POLL_MS = 50;
const FORWARD = 1;
const BACKWARD = -1;

type Direction = typeof BACKWARD | typeof FORWARD;

/** A move to a step: where to, which way, which move it is (a newer one takes over) and where from. */
interface Move {
	readonly direction: Direction;
	readonly origin: string | undefined;
	readonly target: number;
	readonly ticket: number;
}

/**
 * The guided tour: when it runs, which step is current, and where the person goes. It runs once for
 * a person who has not finished or skipped the current introduction, and whenever the help overview
 * opens it again. Closing the first run records the version on the server; closing a repeat run
 * records nothing. A step whose element is missing or not visible is dropped, never shown.
 */
@Injectable({ providedIn: 'root' })
export class Tour {
	private readonly api = inject(IntroductionApi);
	private readonly document = inject(DOCUMENT);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	private readonly timeout = inject(TOUR_ANCHOR_TIMEOUT_MS);

	/** The person who opened the tour again from the help overview. */
	private readonly reopenedFor = signal<string | null>(null);
	/** The person whose tour ended in this visit, so a failed recording does not bring it back. */
	private readonly closedFor = signal<string | null>(null);
	private closing: Promise<void> | null = null;
	private moving = 0;

	private readonly position = signal(0);
	private readonly dropped = signal<readonly string[]>([]);
	private readonly started = signal<string | null>(null);

	/** Whether the person has an introduction they have not finished or skipped. */
	private readonly unseen = computed(() => {
		const me = this.session.me();
		return (
			me !== null &&
			me.setupComplete &&
			me.introductionVersion < INTRODUCTION_VERSION &&
			this.closedFor() !== me.id
		);
	});

	/** Whether the tour should be on screen for the signed-in person. */
	public readonly visible = computed(() => {
		const me = this.session.me();
		return me !== null && (this.reopenedFor() === me.id || this.unseen());
	});

	/** The steps of the person: the ones their permissions allow, in the order of their roles. */
	public readonly steps = computed(() => {
		const me = this.session.me();
		return tourSteps(me?.permissions ?? [], me?.roles ?? []);
	});

	/** The steps still in play: those not dropped because their element was missing. */
	private readonly remaining = computed(() =>
		this.steps().filter((step) => !this.dropped().includes(step.id)),
	);

	/** The current step, once it has been resolved; `null` while the tour is not running. */
	public readonly step = computed<TourStep | null>(() =>
		this.started() === null ? null : (this.remaining()[this.position()] ?? null),
	);

	/** "Schritt x von y": the position among the steps still in play. */
	public readonly progress = computed(() => ({
		current: this.position() + 1,
		total: this.remaining().length,
	}));

	public readonly first = computed(() => this.position() === 0);
	public readonly last = computed(() => this.position() >= this.remaining().length - 1);

	/** Opens the tour again, for a person who may have seen it. */
	public reopen(): void {
		this.reopenedFor.set(this.session.me()?.id ?? null);
	}

	/**
	 * Starts the tour on its first step that can be shown. The shell calls it when `visible` turns on.
	 *
	 * @returns When the first step is on screen, or the tour ended because no step could be shown.
	 */
	public async start(): Promise<void> {
		const me = this.session.me();
		if (me === null || this.started() === me.id) return;
		this.position.set(0);
		this.dropped.set([]);
		this.started.set(me.id);
		await this.go(0, FORWARD);
	}

	/** "Weiter": the next step, or the end after the last one. */
	public async next(): Promise<void> {
		await (this.last() ? this.end() : this.go(this.position() + 1, FORWARD));
	}

	/** "Zurück": the previous step that can be shown. */
	public async back(): Promise<void> {
		if (!this.first()) await this.go(this.position() - 1, BACKWARD);
	}

	/**
	 * Ends the tour ("Fertig", "Überspringen" or Escape). After the first run it records the version;
	 * when that fails, the tour still ends for this visit and the person sees it again next time. Calls
	 * made while an end runs share it.
	 *
	 * @returns When the tour is closed and, after the first run, the answer is in the session.
	 */
	public async end(): Promise<void> {
		this.closing ??= this.finish();
		try {
			await this.closing;
		} finally {
			this.closing = null;
		}
	}

	/**
	 * Shows the step at `target`, opening its page if its element is not on the current one. A step
	 * whose element never appears is dropped and the next one in the direction of travel is tried.
	 *
	 * @param target - The index of the step among those still in play.
	 * @param direction - Which way the person is going.
	 */
	private async go(target: number, direction: Direction): Promise<void> {
		this.moving += 1;
		await this.show({ direction, origin: this.step()?.id, target, ticket: this.moving });
	}

	/**
	 * Shows the step of a move, or drops it and tries the next one when its element is missing.
	 *
	 * @param move - Where the person goes and why.
	 */
	private async show(move: Move): Promise<void> {
		const { direction, origin, target, ticket } = move;
		const step = target < 0 ? undefined : this.remaining().at(target);
		if (step === undefined) {
			// Nothing more to show forwards: the tour is over. Backwards the person stays where they were.
			if (direction === FORWARD) await this.end();
			else
				this.position.set(
					Math.max(
						0,
						this.remaining().findIndex((s) => s.id === origin),
					),
				);
			return;
		}
		if (await this.arrive(step)) {
			if (ticket === this.moving) this.position.set(target);
			return;
		}
		this.dropped.update((ids) => [...ids, step.id]);
		await this.show({ ...move, target: target + Math.min(direction, 0) });
	}

	/**
	 * @param step - A step.
	 * @returns Whether its element is on screen: at once, or after the navigation to its page.
	 */
	private async arrive(step: TourStep): Promise<boolean> {
		if (step.anchor === null || findAnchor(step.anchor, this.document) !== null) return true;
		if (this.router.url.split(/[?#]/u)[0] !== `/${step.route}`) {
			await this.router.navigateByUrl(`/${step.route}`);
		}
		return this.waitFor(step.anchor, Date.now() + this.timeout);
	}

	private async waitFor(anchor: string, until: number): Promise<boolean> {
		if (findAnchor(anchor, this.document) !== null) return true;
		if (Date.now() >= until) return false;
		await firstValueFrom(timer(POLL_MS));
		return this.waitFor(anchor, until);
	}

	private async finish(): Promise<void> {
		const me = this.session.me();
		if (me === null) return;
		const wasUnseen = this.unseen();
		this.reopenedFor.set(null);
		this.started.set(null);
		if (!wasUnseen) return;
		this.closedFor.set(me.id);
		if (await this.api.record()) await this.session.refresh();
	}
}
