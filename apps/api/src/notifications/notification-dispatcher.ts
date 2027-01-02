import { Inject, Injectable, Logger } from '@nestjs/common';

import { CLOCK, type Clock } from '#/common/clock';
import { logError } from '#/common/error-log';
import { APP_CONFIG, type AppConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import {
	type PendingDelivery,
	claimDigest,
	digestRecipients,
	markSkipped,
	pendingForDigest,
	pendingForRetry,
	pendingOf,
	recordAttempt,
	releaseDigest,
} from '#/db/notification-delivery';
import { logMailFailure } from '#/mail/mail-send-error';
import { MAIL_SENDER, MAIL_SEND_BUDGET_MS, type MailSender } from '#/mail/mail-sender';
import {
	DIGEST_LOCAL_HOUR,
	berlinDate,
	berlinDigestCutoff,
	berlinHour,
} from '#/notifications/berlin-time';
import { notificationMail } from '#/notifications/notification-mails';
import { irrelevantDeliveries } from '#/notifications/notification-relevance';

/** Younger deliveries are left to the request that created them. */
const RETRY_MIN_AGE_MS = 60_000;

/** The most deliveries of one retry, and the most people of one digest run. */
const DISPATCH_BATCH = 200;

/** Which deliveries to check for relevance. */
interface RelevanceCheck {
	/** Which would go out now, so that their relevance counts now. Default: all. */
	readonly isSentNow?: (delivery: PendingDelivery) => boolean;
	/** The end of the wait. Default: none. */
	readonly signal?: AbortSignal;
}

/** What happened to the deliveries of a run. */
interface DispatchCounts {
	failed: number;
	sent: number;
	skipped: number;
}

/** How a mail is sent. */
interface MailOptions {
	readonly mode: 'daily' | 'immediate';
	readonly signal?: AbortSignal;
}

/**
 * @param work - Something that takes its time.
 * @param signal - The end of the wait, if there is one.
 * @returns What the work returns.
 * @throws {Error} The signal's reason when it ends first. The work goes on, its result is dropped.
 */
async function within<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
	if (signal === undefined) return work;
	// oxlint-disable-next-line promise/avoid-new -- an abort signal has no promise of its own
	const ended = new Promise<never>((_resolve, reject) => {
		const stop = (): void => {
			reject(new Error('The mail budget ended', { cause: signal.reason }));
		};
		if (signal.aborted) stop();
		else signal.addEventListener('abort', stop, { once: true });
	});
	return Promise.race([work, ended]);
}

/**
 * @param deliveries - Deliveries of several people.
 * @returns The deliveries of each person.
 */
function byRecipient(deliveries: readonly PendingDelivery[]): (readonly PendingDelivery[])[] {
	const groups = new Map<string, PendingDelivery[]>();
	for (const delivery of deliveries) {
		const own = groups.get(delivery.recipientId);
		if (own === undefined) groups.set(delivery.recipientId, [delivery]);
		else own.push(delivery);
	}
	return [...groups.values()];
}

/**
 * @param deliveries - Deliveries.
 * @returns Their ids.
 */
function idsOf(deliveries: readonly PendingDelivery[]): string[] {
	return deliveries.map(({ id }) => id);
}

/**
 * Sends the pending notification mails: right after the change, again after a failure, and once a
 * day as a digest. One mail per person and run. What must not go out (mail is off, the person chose
 * so or is deactivated, or it no longer concerns them) is marked as skipped when it would be sent.
 */
@Injectable()
class NotificationDispatcher {
	private readonly logger = new Logger(NotificationDispatcher.name);

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(MAIL_SENDER) private readonly mail: MailSender,
		@Inject(APP_CONFIG) private readonly config: AppConfig,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(MAIL_SEND_BUDGET_MS) private readonly budgetMs: number,
	) {}

	/**
	 * Sends the mails of a change to the people who hear at once. Called after the commit and
	 * awaited before the answer: the relevance check and all mails together get
	 * `MAIL_SEND_BUDGET_MS`. Never throws; what does not go out in time waits for the retry.
	 *
	 * @param notificationIds - What `notify` returned.
	 */
	public async sendNow(notificationIds: readonly string[]): Promise<void> {
		try {
			const signal = AbortSignal.timeout(this.budgetMs);
			const now = this.clock.now();
			const pending = await pendingOf(this.db, notificationIds);
			const { due } = await this.skipUnwanted(
				pending.filter(({ dueAt }) => dueAt <= now),
				// The others wait for the digest, which checks them when it is written.
				{ isSentNow: ({ mode }) => mode === 'immediate', signal },
			);
			const immediate = due.filter(({ mode }) => mode === 'immediate');
			await Promise.all(
				byRecipient(immediate).map(async (own: readonly PendingDelivery[]) =>
					this.send(own, { mode: 'immediate', signal }),
				),
			);
		} catch (error) {
			logError(this.logger, 'Sending the notifications failed', error);
		}
	}

	/**
	 * Sends what waits for people who hear at once, for example after a failure.
	 *
	 * @returns What happened to the deliveries.
	 */
	public async retry(): Promise<DispatchCounts> {
		const now = this.clock.now();
		const pending = await pendingForRetry(this.db, {
			all: !this.mail.enabled,
			createdBefore: new Date(now.getTime() - RETRY_MIN_AGE_MS),
			limit: DISPATCH_BATCH,
			now,
		});
		const { due, skipped } = await this.skipUnwanted(pending);
		const counts: DispatchCounts = { failed: 0, sent: 0, skipped };
		for (const own of byRecipient(due)) {
			// One mail after another, gentle on the mail service.
			// oxlint-disable-next-line no-await-in-loop -- see above
			const isSent = await this.send(own, { mode: 'immediate' });
			counts[isSent ? 'sent' : 'failed'] += own.length;
		}
		return counts;
	}

	/**
	 * Sends the daily summaries, from 07:00 in Berlin on: per person one mail a day with everything
	 * that came before 07:00.
	 *
	 * @returns What happened to the deliveries.
	 */
	public async digest(): Promise<DispatchCounts> {
		const counts: DispatchCounts = { failed: 0, sent: 0, skipped: 0 };
		const now = this.clock.now();
		if (berlinHour(now) < DIGEST_LOCAL_HOUR) return counts;
		const cutoff = berlinDigestCutoff(now);
		for (const userId of await digestRecipients(this.db, cutoff, DISPATCH_BATCH)) {
			// oxlint-disable-next-line no-await-in-loop -- one mail after another
			const { outcome, size } = await this.digestFor(userId, now);
			counts[outcome] += size;
		}
		return counts;
	}

	/**
	 * Sends one person's digest, if no other run of the day did.
	 *
	 * @param userId - The person.
	 * @param now - The time of the run.
	 * @returns What happened to how many deliveries.
	 */
	private async digestFor(
		userId: string,
		now: Readonly<Date>,
	): Promise<{ outcome: keyof DispatchCounts; size: number }> {
		const day = berlinDate(now);
		if (!(await claimDigest(this.db, userId, day))) return { outcome: 'skipped', size: 0 };
		// Read after the claim: another run may have sent them in between.
		const pending = await pendingForDigest(this.db, userId, berlinDigestCutoff(now));
		const { due, skipped } = await this.skipUnwanted(pending).catch(async (error: unknown) => {
			await releaseDigest(this.db, userId, day);
			throw error;
		});
		if (due.length === 0) return { outcome: 'skipped', size: skipped };
		if (await this.send(due, { mode: 'daily' })) return { outcome: 'sent', size: due.length };
		await releaseDigest(this.db, userId, day);
		return { outcome: 'failed', size: due.length };
	}

	/**
	 * Marks the deliveries that must not go out as skipped.
	 *
	 * @param pending - Pending deliveries.
	 * @param check - Which to check for relevance, and for how long.
	 * @param check.isSentNow - Which would go out now.
	 * @param check.signal - The end of the wait.
	 * @returns The others, and how many were skipped. Nothing is marked when a check fails or takes
	 *   too long.
	 */
	private async skipUnwanted(
		pending: readonly PendingDelivery[],
		{ isSentNow = () => true, signal }: RelevanceCheck = {},
	): Promise<{ due: PendingDelivery[]; skipped: number }> {
		const due: PendingDelivery[] = [];
		const unwanted: PendingDelivery[] = [];
		for (const delivery of pending) {
			const isWanted =
				this.mail.enabled && delivery.mode !== 'off' && delivery.deactivatedAt === null;
			(isWanted ? due : unwanted).push(delivery);
		}
		const checked = due.filter((delivery) => isSentNow(delivery));
		const irrelevant = await within(
			irrelevantDeliveries(this.db, checked, this.clock.now()),
			signal,
		);
		const skipped = [...idsOf(unwanted), ...irrelevant];
		await markSkipped(this.db, skipped);
		return { due: due.filter(({ id }) => !irrelevant.has(id)), skipped: skipped.length };
	}

	/**
	 * Sends one mail about one person's deliveries and records the attempt.
	 *
	 * @param deliveries - The person's deliveries, at least one.
	 * @param options - The mode and the time limit.
	 * @returns Whether the mail went out.
	 */
	private async send(
		deliveries: readonly PendingDelivery[],
		options: MailOptions,
	): Promise<boolean> {
		const isSent = await this.trySend(deliveries, options);
		await recordAttempt(this.db, idsOf(deliveries), { at: this.clock.now(), sent: isSent });
		return isSent;
	}

	private async trySend(
		deliveries: readonly PendingDelivery[],
		{ mode, signal }: MailOptions,
	): Promise<boolean> {
		const [{ email, locale, name }] = deliveries;
		try {
			const mail = await notificationMail({
				appOrigin: this.config.appOrigin,
				items: deliveries,
				locale,
				mode,
				name,
				now: this.clock.now(),
			});
			await this.mail.send({ ...mail, to: email }, signal === undefined ? {} : { signal });
			return true;
		} catch (error) {
			logMailFailure(this.logger, 'Notification delivery failed', error);
			return false;
		}
	}
}

export type { DispatchCounts };
export { NotificationDispatcher };
