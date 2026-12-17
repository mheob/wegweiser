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

describe('access mails', () => {
	it('addresses the board with du', () => {
		const mail = accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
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

	it('addresses the property management with Sie', () => {
		const mail = accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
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

	it('addresses a person with the board role among others with du', () => {
		const mail = accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			name: 'Paula Probe',
			purpose: 'invite',
			roles: ['admin', 'board'],
		});

		expect(mail.text).toContain('Hallo Paula Probe,');
	});

	it('shows the expiry as a concrete date', () => {
		const mail = accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail.text).toContain('bis zum 08.01.2027');
	});

	it('uses Berlin time for the date', () => {
		const mail = accessMail({
			expiresAt: new Date('2027-01-08T23:30:00Z'),
			link: LINK,
			name: 'Erika Beispiel',
			purpose: 'invite',
			roles: ['board'],
		});

		expect(mail.text).toContain('bis zum 09.01.2027');
	});

	it('uses the reset wording', () => {
		const mail = accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			name: 'Max Muster',
			purpose: 'reset',
			roles: ['property_management'],
		});

		expect(mail.subject).toBe('Neuer Zugang zu WEGweiser');
		expect(mail.kind).toBe('reset');
		expect(mail.text).toBe(MANAGEMENT_RESET);
	});

	it('uses the reset wording with du for the board', () => {
		const mail = accessMail({
			expiresAt: EXPIRES_AT,
			link: LINK,
			name: 'Erika Beispiel',
			purpose: 'reset',
			roles: ['board'],
		});

		expect(mail.text).toContain(
			'für deinen Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richtest du deine Anmeldung neu ein:',
		);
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
