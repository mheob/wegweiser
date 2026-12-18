import { describe, expect, it } from 'vite-plus/test';

import { accessMail } from '#/mail/access-mails';
import { DisabledMailSender } from '#/mail/disabled-mail-sender';
import { MemoryMailSender } from '#test/memory-mail-sender';

const LINK = 'https://beirat.example.org/einladung#token-123';
const EXPIRES_AT = new Date('2027-01-08T10:00:00Z');

const BOARD_INVITATION = [
	'Hallo Erika Beispiel,',
	'',
	'du bist zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richtest du deinen Zugang ein:',
	'',
	LINK,
	'',
	'Der Link gilt bis zum 08.01.2027 und funktioniert nur einmal.',
	'',
	'Viele Grüße',
	'',
	'WEGweiser',
].join('\n');

const MANAGEMENT_RESET = [
	'Guten Tag Max Muster,',
	'',
	'für Ihren Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richten Sie Ihre Anmeldung neu ein:',
	'',
	LINK,
	'',
	'Der Link gilt bis zum 08.01.2027 und funktioniert nur einmal.',
	'',
	'Viele Grüße',
	'',
	'WEGweiser',
].join('\n');

const ENGLISH_INVITATION = [
	'Hello Erika Beispiel,',
	'',
	"You're invited to WEGweiser, the shared workspace of the advisory board and the property management. Use this link to set up your access:",
	'',
	LINK,
	'',
	'The link is valid until 8 January 2027 and can be used only once.',
	'',
	'Kind regards',
	'',
	'WEGweiser',
].join('\n');

const ENGLISH_RESET = [
	'Hello Max Muster,',
	'',
	'A new link is ready for your access to WEGweiser. Use it to set up your sign-in again:',
	'',
	LINK,
	'',
	'The link is valid until 8 January 2027 and can be used only once.',
	'',
	'Kind regards',
	'',
	'WEGweiser',
].join('\n');

describe('access mails', () => {
	it('addresses the board with du', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'de',
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail).toStrictEqual({
			kind: 'invitation',
			subject: 'Einladung zu WEGweiser',
			text: BOARD_INVITATION,
		});
		expect(mail.text.split('\n')).toContain(LINK);
	});

	it('addresses the property management with Sie', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'de',
			name: 'Max Muster',
			purpose: 'invite',
			roles: ['property_management'],
		});

		expect(mail.text).toContain('Guten Tag Max Muster,');
		expect(mail.text).toContain('richten Sie Ihren Zugang ein');
		expect(mail.text).toContain(
			'Sie sind zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung.',
		);
	});

	it('addresses a person with the board role among others with du', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'de',
			name: 'Paula Probe',
			purpose: 'invite',
			roles: ['admin', 'board'],
		});

		expect(mail.text).toContain('Hallo Paula Probe,');
	});

	it('shows the expiry as a concrete date', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'de',
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail.text).toContain('bis zum 08.01.2027');
	});

	it('uses Berlin time for the date', async () => {
		const mail = await accessMail({
			expiresAt: new Date('2027-01-08T23:30:00Z'),
			link: LINK,
			locale: 'de',
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail.text).toContain('bis zum 09.01.2027');
	});

	it('uses the reset wording', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'de',
			name: 'Max Muster',
			purpose: 'reset',
			roles: ['property_management'],
		});

		expect(mail.subject).toBe('Neuer Zugang zu WEGweiser');
		expect(mail.kind).toBe('reset');
		expect(mail.text).toBe(MANAGEMENT_RESET);
	});

	it('uses the reset wording with du for the board', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'de',
			name: 'Erika Beispiel',
			purpose: 'reset',
			roles: ['board'],
		});

		expect(mail.text).toContain(
			'für deinen Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richtest du deine Anmeldung neu ein:',
		);
	});

	it('writes the English invitation', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'en',
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail).toStrictEqual({
			kind: 'invitation',
			subject: 'Invitation to WEGweiser',
			text: ENGLISH_INVITATION,
		});
		expect(mail.text.split('\n')).toContain(LINK);
		expect(mail.text).toContain(
			'The link is valid until 8 January 2027 and can be used only once.',
		);
	});

	it('writes the English invitation the same for every role', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'en',
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['property_management'],
		});

		expect(mail.text).toBe(ENGLISH_INVITATION);
	});

	it('writes the English reset mail', async () => {
		const mail = await accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			locale: 'en',
			name: 'Max Muster',
			purpose: 'reset',
			roles: ['property_management'],
		});

		expect(mail).toStrictEqual({
			kind: 'reset',
			subject: 'New access to WEGweiser',
			text: ENGLISH_RESET,
		});
	});

	it('uses the English Berlin date', async () => {
		const mail = await accessMail({
			expiresAt: new Date('2027-01-08T23:30:00Z'),
			link: LINK,
			locale: 'en',
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail.text).toContain('valid until 9 January 2027 and');
	});

	it('shows a name with ICU characters as typed', async () => {
		const name = "O'Neil {x} <b>";
		const greetings = await Promise.all(
			(['de', 'en'] as const).map(async (locale) => {
				const mail = await accessMail({
					expiresAt: EXPIRES_AT,
					link: LINK,
					locale,
					name,
					purpose: 'invite',
					roles: ['board'],
				});
				return mail.text.split('\n')[0];
			}),
		);

		expect(greetings).toStrictEqual([`Hallo ${name},`, `Hello ${name},`]);
	});
});

describe('mail senders', () => {
	it('the disabled sender is off', async () => {
		const sender = new DisabledMailSender();

		expect(sender.enabled).toBe(false);
		await expect(
			sender.send({ kind: 'invitation', subject: 's', text: 't', to: 'a@example.org' }),
		).rejects.toThrow('disabled');
	});

	it('the memory sender records what it sends', async () => {
		const sender = new MemoryMailSender();
		const mail = { kind: 'reset', subject: 's', text: 't', to: 'a@example.org' } as const;
		await sender.send(mail);

		expect(sender.enabled).toBe(true);
		expect(sender.sent).toStrictEqual([mail]);
	});
});
