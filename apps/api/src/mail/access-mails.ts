import {
	formatBerlinDate,
	formOfAddress,
	getTranslator,
	type Locale,
	type Role,
} from '@wegweiser/shared';

import type { OutgoingMail } from '#/mail/mail-sender';

interface AccessMailInput {
	readonly name: string;
	readonly locale: Locale;
	readonly roles: readonly Role[];
	readonly link: string;
	readonly expiresAt: Readonly<Date>;
	readonly purpose: 'invite' | 'reset';
}

// Plain text in the recipient's language: paragraphs separated by a blank line, the link alone on
// its own line. The date is formatted here (Berlin time), not by the message: ICU formats a `Date`
// in the runtime's time zone.
export async function accessMail(
	input: Readonly<AccessMailInput>,
): Promise<Omit<OutgoingMail, 'to'>> {
	const t = await getTranslator(input.locale);
	const form = formOfAddress(input.roles);
	const text = [
		t(`mail.access.${input.purpose}.greeting`, { form, name: input.name }),
		t(`mail.access.${input.purpose}.intro`, { form }),
		input.link,
		t('mail.access.expiry', { date: formatBerlinDate(input.expiresAt, input.locale) }),
		t('mail.access.farewell'),
		t('mail.access.signature'),
	].join('\n\n');

	return {
		kind: input.purpose === 'invite' ? 'invitation' : 'reset',
		subject: t(`mail.access.${input.purpose}.subject`),
		text,
	};
}
