import { type Locale, getTranslator } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { berlinDate, berlinDigestCutoff, berlinHour } from '#/notifications/berlin-time';
import { NOTIFICATION_KINDS } from '#/notifications/notification-kinds';
import { type NotificationMailInput, notificationMail } from '#/notifications/notification-mails';

const NOW = new Date('2027-01-15T10:00:00Z');
const ROLES_CHANGED = { data: { roles: ['admin', 'board'] }, kind: 'roles.changed' } as const;

const ENTRY = { entryId: '00000000-0000-4000-8000-000000000000', key: 'x', name: 'a' };
const REMINDERS = [
	'maintenance.announce',
	'maintenance.appointment',
	'maintenance.overdue',
	'maintenance.report',
	'maintenance.weeks',
] as const;

const TASK = { name: 'a', taskId: '00000000-0000-4000-8000-000000000000' };

/**
 * @param overrides - What differs from an immediate mail with one item to Erika Beispiel.
 * @returns The input of `notificationMail`.
 */
function input(overrides: Partial<NotificationMailInput> = {}): NotificationMailInput {
	return {
		appOrigin: 'http://localhost:3000',
		items: [ROLES_CHANGED],
		locale: 'de',
		mode: 'immediate',
		name: 'Erika Beispiel',
		now: NOW,
		...overrides,
	};
}

const ONE_ITEM = `Hallo Erika Beispiel,

Deine Rollen sind jetzt: Beirat, Admin.
http://localhost:3000/

Viele Grüße
WEGweiser

Du bekommst diese E-Mail, weil du Benachrichtigungen sofort erhältst. Einstellen kannst du das hier: http://localhost:3000/einstellungen`;

const DIGEST = `Hallo Erika Beispiel,

Das ist neu in WEGweiser:

Deine Rollen sind jetzt: Beirat, Admin.
http://localhost:3000/

Viele Grüße
WEGweiser

Du bekommst diese E-Mail, weil du einmal täglich eine Zusammenfassung erhältst. Einstellen kannst du das hier: http://localhost:3000/einstellungen`;

describe(notificationMail, () => {
	it('an immediate mail uses du', async () => {
		await expect(notificationMail(input())).resolves.toStrictEqual({
			kind: 'notification',
			locale: 'de',
			subject: 'Deine Rollen in WEGweiser wurden geändert',
			text: ONE_ITEM,
		});
	});

	it('several items get a counting subject', async () => {
		const mail = await notificationMail(input({ items: [ROLES_CHANGED, ROLES_CHANGED] }));

		expect(mail.subject).toBe('WEGweiser: 2 Neuigkeiten');
		expect(mail.text).toContain('\n\nEs gibt 2 Neuigkeiten in WEGweiser:\n\n');
	});

	it('a digest names the Berlin date', async () => {
		const now = new Date('2027-03-27T23:30:00Z');

		await expect(notificationMail(input({ mode: 'daily', now }))).resolves.toStrictEqual({
			kind: 'digest',
			locale: 'de',
			subject: 'WEGweiser: Zusammenfassung vom 28.03.2027',
			text: DIGEST,
		});
	});

	it('an English recipient gets English text', async () => {
		const mail = await notificationMail(input({ locale: 'en' }));

		expect(mail.subject).toBe('Your roles in WEGweiser have changed');
		expect(mail.text).toContain('Your roles are now: Advisory board, Admin.');

		const several = await notificationMail(
			input({ items: [ROLES_CHANGED, ROLES_CHANGED], locale: 'en' }),
		);

		expect(several.subject).toBe('WEGweiser: 2 updates');
	});

	it("a digest names the date in the recipient's language", async () => {
		const now = new Date('2027-03-27T23:30:00Z');
		const mail = await notificationMail(input({ locale: 'en', mode: 'daily', now }));

		expect(mail.subject).toBe('WEGweiser: Summary of 28 March 2027');
	});

	it('writes a new comment in both languages', async () => {
		const items = [{ data: TASK, kind: 'task.commented' }] as const;

		const german = await notificationMail(input({ items }));
		const english = await notificationMail(input({ items, locale: 'en' }));

		expect(german.subject).toBe('Neuer Kommentar: a');
		expect(german.text).toContain(
			`Zur Aufgabe „a“ gibt es einen neuen Kommentar.\nhttp://localhost:3000/aufgaben/${TASK.taskId}`,
		);
		expect(english.subject).toBe('New comment: a');
		expect(english.text).toContain('There is a new comment on the task “a”.');
	});

	it.each<Locale>(['de', 'en'])('each reminder of the maintenance differs (%s)', async (locale) => {
		const items = REMINDERS.map((kind) => ({ data: { ...ENTRY, date: '2027-03-31' }, kind }));
		const { text } = await notificationMail(input({ items, locale }));
		const blocks = text.split('\n\n').filter((block) => block.includes('/wartung/'));

		expect(new Set(blocks).size).toBe(REMINDERS.length);
		expect(blocks.filter((block) => /\d{2}\.|2027/u.test(block))).toStrictEqual([]);
	});

	// Scaleway refuses shorter subjects.
	it.each<Locale>(['de', 'en'])('every subject has at least 10 characters (%s)', async (locale) => {
		const t = await getTranslator(locale);
		const subjects = [
			t('notification.mail.several.subject', { count: 2 }),
			t('notification.mail.daily.subject', { date: '1 May 2027' }),
			NOTIFICATION_KINDS['roles.changed'].render({ roles: ['board'] }, { locale, t }).subject,
			// The shortest task name there is.
			NOTIFICATION_KINDS['task.assigned'].render(TASK, { locale, t }).subject,
			NOTIFICATION_KINDS['task.due'].render({ ...TASK, due: '2027-01-15' }, { locale, t }).subject,
			NOTIFICATION_KINDS['task.commented'].render(TASK, { locale, t }).subject,
			...REMINDERS.map((kind) => NOTIFICATION_KINDS[kind].render(ENTRY, { locale, t }).subject),
		];

		expect(subjects).toHaveLength(Object.keys(NOTIFICATION_KINDS).length + 2);
		expect(subjects.filter((subject) => subject.length < 10)).toStrictEqual([]);
	});
});

describe('time in Berlin', () => {
	it.each([
		['2027-01-15T05:59:00Z', '2027-01-15', 6],
		['2027-07-15T05:00:00Z', '2027-07-15', 7],
		['2027-03-27T23:30:00Z', '2027-03-28', 0],
		['2027-10-31T06:00:00Z', '2027-10-31', 7],
	])('%s is the day %s, hour %i', (instant, date, hour) => {
		const at = new Date(instant);

		expect(berlinDate(at)).toBe(date);
		expect(berlinHour(at)).toBe(hour);
	});

	it.each([
		['2027-01-15T12:00:00Z', '2027-01-15T06:00:00.000Z'],
		['2027-07-15T00:30:00Z', '2027-07-15T05:00:00.000Z'],
		['2027-03-28T12:00:00Z', '2027-03-28T05:00:00.000Z'],
		['2027-10-30T23:00:00Z', '2027-10-31T06:00:00.000Z'],
	])('the digest of %s covers what is due before %s', (now, cutoff) => {
		expect(berlinDigestCutoff(new Date(now)).toISOString()).toBe(cutoff);
	});
});
