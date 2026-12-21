/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { DOCUMENT } from '@angular/common';
import type { ElementRef, OnInit } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	effect,
	inject,
	Injector,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { tourStepTextKey, tourStepTitleKey } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { Tour } from '#/tour/tour';
import { findAnchor } from '#/tour/tour-anchors';

/** Space between the element and its ring, and between the ring and the popover, in pixels. */
const GAP_PX = 4;
const POPOVER_GAP_PX = 12;
const EDGE_PX = 8;
/** Where `wg-popover` turns into a bottom sheet (`bundle.css`). */
const SHEET_QUERY = '(max-width: 640px)';

interface Box {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

interface Spot {
	readonly left: number;
	readonly top: number;
}

/**
 * @param value - A position along one axis.
 * @param extent - The popover's size along it.
 * @param limit - The window's size along it.
 * @returns The position, kept inside the window.
 */
function inside(value: number, extent: number, limit: number): number {
	return Math.max(EDGE_PX, Math.min(value, limit - extent - EDGE_PX));
}

/**
 * Where the popover goes next to the element: below it, above it, right of it, or left of it, the
 * first that fits in the window; below, kept inside the window, when none fits.
 *
 * @param anchor - The element's box.
 * @param size - The popover's width and height.
 * @param view - The window's width and height.
 * @returns The popover's top left corner.
 */
function spotFor(anchor: Box, size: Box, view: Box): Spot {
	const across = inside(anchor.left, size.width, view.width);
	const along = inside(anchor.top, size.height, view.height);
	const below = { left: across, top: anchor.top + anchor.height + POPOVER_GAP_PX };
	const candidates: readonly Spot[] = [
		below,
		{ left: across, top: anchor.top - POPOVER_GAP_PX - size.height },
		{ left: anchor.left + anchor.width + POPOVER_GAP_PX, top: along },
		{ left: anchor.left - POPOVER_GAP_PX - size.width, top: along },
	];
	const fits = (spot: Spot): boolean =>
		spot.left >= EDGE_PX &&
		spot.top >= EDGE_PX &&
		spot.left + size.width <= view.width - EDGE_PX &&
		spot.top + size.height <= view.height - EDGE_PX;
	return candidates.find((spot) => fits(spot)) ?? { left: below.left, top: along };
}

/**
 * @param box - The element's box.
 * @returns The ring around it.
 */
function ringAround(box: DOMRect): Box {
	return {
		height: box.height + 2 * GAP_PX,
		left: box.left - GAP_PX,
		top: box.top - GAP_PX,
		width: box.width + 2 * GAP_PX,
	};
}

/**
 * Puts the popover in the top layer unless it is there already.
 *
 * @param element - The popover element, once rendered.
 */
function open(element: ElementRef<HTMLElement> | undefined): void {
	const node = element?.nativeElement;
	if (node === undefined || typeof node.showPopover !== 'function') return;
	if (!node.matches(':popover-open')) node.showPopover();
}

/**
 * The popover of the guided tour: the current step as a non-modal dialog next to its element, with a
 * ring around the element. The page behind stays operable and readable by screen reader. Focus moves
 * to the step's title on every step; Escape ends the tour; afterwards focus returns to where it was.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(document:keydown.escape)': 'escape($event)' },
	imports: [RouterLink, TPipe],
	selector: 'app-tour-popover',
	styleUrl: './tour-popover.css',
	templateUrl: './tour-popover.html',
})
export class TourPopover implements OnInit {
	protected readonly tour = inject(Tour);
	private readonly document = inject(DOCUMENT);
	private readonly injector = inject(Injector);

	private readonly ringElement = viewChild<ElementRef<HTMLElement>>('ringBox');
	private readonly dialogElement = viewChild<ElementRef<HTMLElement>>('dialog');
	private readonly headingElement = viewChild<ElementRef<HTMLElement>>('heading');

	/** The ring around the element of the current step; `null` for a step without an element. */
	protected readonly ring = signal<Box | null>(null);
	/** Where the popover sits next to the element; `null` for the sheet and the centered step. */
	protected readonly placement = signal<Spot | null>(null);
	/** Whether the phone's sheet sits at the top, so it does not cover an element in the lower half. */
	protected readonly onTop = signal(false);

	protected readonly textKey = tourStepTextKey;
	protected readonly titleKey = tourStepTitleKey;

	private readonly previousFocus = this.document.activeElement;
	private observer: ResizeObserver | null = null;

	public constructor() {
		const view = this.document.defaultView;
		const remeasure = (): void => {
			this.measure();
		};
		view?.addEventListener('resize', remeasure);
		this.document.addEventListener('scroll', remeasure, true);
		inject(DestroyRef).onDestroy(() => {
			view?.removeEventListener('resize', remeasure);
			this.document.removeEventListener('scroll', remeasure, true);
			this.observer?.disconnect();
			this.restoreFocus();
		});
		effect(() => {
			const step = this.tour.step();
			untracked(() => {
				if (step === null) return;
				afterNextRender(
					() => {
						this.present();
					},
					{ injector: this.injector },
				);
			});
		});
	}

	/** Starts the tour on its first step; the shell does not wait for it. */
	public ngOnInit(): void {
		// oxlint-disable-next-line eslint/no-void -- fire and forget: the shell does not wait for the first step
		void this.tour.start();
	}

	protected async next(): Promise<void> {
		await this.tour.next();
	}

	protected async back(): Promise<void> {
		await this.tour.back();
	}

	protected async end(): Promise<void> {
		await this.tour.end();
	}

	/**
	 * Escape ends the tour from anywhere on the page.
	 *
	 * @param event - The key press; one another control already handled is left alone.
	 */
	protected async escape(event: Event): Promise<void> {
		if (!event.defaultPrevented) await this.tour.end();
	}

	/** Shows the step: popovers in the top layer (ring first, so the dialog lies above it), the element in view, focus on the title. */
	private present(): void {
		open(this.ringElement());
		open(this.dialogElement());
		this.watch(this.anchor());
		this.measure();
		this.headingElement()?.nativeElement.focus({ preventScroll: true });
	}

	/**
	 * Scrolls the element into view and follows its size.
	 *
	 * @param anchor - The element of the step, or `null` for a step without one.
	 */
	private watch(anchor: HTMLElement | null): void {
		this.observer?.disconnect();
		if (anchor === null) return;
		anchor.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
		this.observer = new ResizeObserver(() => {
			this.measure();
		});
		this.observer.observe(anchor);
	}

	private anchor(): HTMLElement | null {
		const anchor = this.tour.step()?.anchor ?? null;
		return anchor === null ? null : findAnchor(anchor, this.document);
	}

	/** Puts the ring on the element and the popover next to it; called again on scroll and resize. */
	private measure(): void {
		const anchor = this.anchor();
		const view = this.document.defaultView;
		const box = anchor?.getBoundingClientRect();
		this.ring.set(box === undefined ? null : ringAround(box));
		if (box === undefined || view === null) {
			this.place(null, null);
			return;
		}
		this.place(box, view);
	}

	/**
	 * @param box - The element's box, or `null` for a step without an element.
	 * @param view - The window.
	 */
	private place(box: DOMRect | null, view: Window | null): void {
		const dialog = this.dialogElement()?.nativeElement.getBoundingClientRect();
		const sheet = view?.matchMedia(SHEET_QUERY).matches ?? false;
		// A phone's sheet sits at the top when the element is in the lower half, so it does not cover it.
		this.onTop.set(sheet && box !== null && view !== null && box.top > view.innerHeight / 2);
		if (box === null || view === null || sheet || dialog === undefined) {
			this.placement.set(null);
			return;
		}
		const anchor = { height: box.height, left: box.left, top: box.top, width: box.width };
		const size = { height: dialog.height, left: 0, top: 0, width: dialog.width };
		this.placement.set(
			spotFor(anchor, size, { height: view.innerHeight, left: 0, top: 0, width: view.innerWidth }),
		);
	}

	/** Focus goes back to where it was before the tour, or to the main content when that is gone. */
	private restoreFocus(): void {
		const previous = this.previousFocus;
		const target =
			previous instanceof HTMLElement && previous !== this.document.body && previous.isConnected
				? previous
				: this.document.querySelector<HTMLElement>('#main');
		target?.focus({ preventScroll: true });
	}
}
