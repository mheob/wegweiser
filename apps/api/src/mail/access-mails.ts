import { formOfAddress, type Role } from '@wegweiser/shared';

import type { OutgoingMail } from '#/mail/mail-sender';

interface AccessMailInput {
	readonly name: string;
	readonly roles: readonly Role[];
	readonly link: string;
	readonly expiresAt: Date;
	readonly purpose: 'invite' | 'reset';
}

interface Wording {
	readonly greeting: string;
	readonly intro: string;
	readonly subject: string;
}

const WORDINGS = {
	invite: {
		Sie: {
			greeting: 'Guten Tag',
			intro:
				'Sie sind zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richten Sie Ihren Zugang ein:',
			subject: 'Einladung zu WEGweiser',
		},
		du: {
			greeting: 'Hallo',
			intro:
				'du bist zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richtest du deinen Zugang ein:',
			subject: 'Einladung zu WEGweiser',
		},
	},
	reset: {
		Sie: {
			greeting: 'Guten Tag',
			intro:
				'für Ihren Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richten Sie Ihre Anmeldung neu ein:',
			subject: 'Neuer Zugang zu WEGweiser',
		},
		du: {
			greeting: 'Hallo',
			intro:
				'für deinen Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richtest du deine Anmeldung neu ein:',
			subject: 'Neuer Zugang zu WEGweiser',
		},
	},
} as const satisfies Record<AccessMailInput['purpose'], Record<'du' | 'Sie', Wording>>;

const DATE_FORMAT = new Intl.DateTimeFormat('de-DE', {
	day: '2-digit',
	month: '2-digit',
	timeZone: 'Europe/Berlin',
	year: 'numeric',
});

// `Date` is mutable by type, but this function only reads it.
// Plain German text: paragraphs separated by a blank line, the link alone on its own line.
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types
export function accessMail(input: Readonly<AccessMailInput>): Omit<OutgoingMail, 'to'> {
	const wording = WORDINGS[input.purpose][formOfAddress(input.roles)];
	const text = [
		`${wording.greeting} ${input.name},`,
		wording.intro,
		input.link,
		`Der Link gilt bis zum ${DATE_FORMAT.format(input.expiresAt)} und funktioniert nur einmal.`,
		'Viele Grüße',
		'WEGweiser',
	].join('\n\n');

	return {
		kind: input.purpose === 'invite' ? 'invitation' : 'reset',
		subject: wording.subject,
		text,
	};
}
