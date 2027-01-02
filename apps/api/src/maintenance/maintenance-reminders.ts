/* oxlint-disable typescript/prefer-readonly-parameter-types -- entries of the contract and Drizzle's transaction are mutable types */
import { Inject, Injectable } from '@nestjs/common';

import { DB, type Db } from '#/db/client';
import {
	type ReminderRecord,
	createMaintenanceRemindersRepository,
	reminderId,
} from '#/db/maintenance-reminders-repository';
import { createMaintenanceRepository } from '#/db/maintenance-repository';
import { notifyAll } from '#/db/notifications';
import { MAIL_SENDER, type MailSender } from '#/mail/mail-sender';
import {
	type DueReminder,
	dueReminders,
	reminderRecipients,
} from '#/maintenance/maintenance-reminder-rules';
import { listMaintenance } from '#/maintenance/maintenance-views';
import {
	DIGEST_LOCAL_HOUR,
	berlinDate,
	berlinDigestCutoff,
	berlinHour,
} from '#/notifications/berlin-time';
import { REMINDER_NOTIFICATIONS } from '#/notifications/notification-kinds';

/** What an entry is to be reminded of, and who. */
interface ReminderState {
	readonly entryId: string;
	readonly name: string;
	/** Everything that is due, whether or not it was created before. */
	readonly due: readonly DueReminder[];
	readonly recipients: readonly string[];
}

/** A reminder of an entry. */
interface EntryReminder {
	readonly reminder: DueReminder;
	readonly state: ReminderState;
}

/**
 * @param db - The database, or a transaction.
 * @param today - The day in Berlin.
 * @param entryIds - Only these entries, as far as they exist. Default: all.
 * @returns The entries with their reminders, with the same number of queries however many there are.
 */
async function reminderStates(
	db: Db,
	today: string,
	entryIds?: readonly string[],
): Promise<ReminderState[]> {
	const entries = await listMaintenance(db, entryIds);
	const pastDateIds = await createMaintenanceRemindersRepository(db).pastDateIds(
		entries.map(({ id }) => id),
	);
	const people = await createMaintenanceRepository(db).people();
	const board = people.map(({ id }) => id);
	return entries.map((entry) => ({
		due: dueReminders(entry, pastDateIds, today),
		entryId: entry.id,
		name: entry.name,
		recipients: reminderRecipients(entry, board),
	}));
}

/** Reminds the board of what the maintenance needs. */
@Injectable()
class MaintenanceReminders {
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(MAIL_SENDER) private readonly mail: MailSender,
	) {}

	/**
	 * Creates the reminders that are due and were never created, from 07:00 in Berlin on: one per
	 * entry and date, for everyone it concerns now. They are due just before the end of today's
	 * digest, so that it holds them. While mail is off none is created: each is created only once,
	 * and would be skipped for good.
	 *
	 * @param now - The time of the run.
	 * @returns The ids of the notifications, for `NotificationDispatcher.sendNow`.
	 */
	public async create(now: Readonly<Date>): Promise<string[]> {
		if (!this.mail.enabled || berlinHour(now) < DIGEST_LOCAL_HOUR) return [];
		const dueAt = new Date(berlinDigestCutoff(now).getTime() - 1);
		return this.db.transaction(async (tx) => {
			const states = await reminderStates(tx, berlinDate(now));
			const reminders = states
				// Without anyone on the board it waits for someone.
				.filter(({ recipients }: ReminderState) => recipients.length > 0)
				.flatMap((state: ReminderState) =>
					state.due.map((reminder: DueReminder) => ({ reminder, state })),
				);
			const claimed = await createMaintenanceRemindersRepository(tx).claim(
				reminders.map(({ reminder: { key, kind }, state: { entryId } }: EntryReminder) => ({
					entryId,
					key,
					kind,
				})),
				now,
			);
			const fresh = new Set(claimed.map((record: ReminderRecord) => reminderId(record)));
			return notifyAll(
				tx,
				reminders
					.filter(({ reminder: { key, kind }, state: { entryId } }: EntryReminder) =>
						fresh.has(reminderId({ entryId, key, kind })),
					)
					.map(({ reminder: { date, key, kind }, state }: EntryReminder) => ({
						actorId: null,
						data: { date, entryId: state.entryId, key, name: state.name },
						dueAt,
						kind: REMINDER_NOTIFICATIONS[kind],
						now,
						recipients: state.recipients,
						subject: { id: state.entryId, type: 'maintenance_entry' },
					})),
			);
		});
	}
}

export { MaintenanceReminders, reminderStates };
