import { phoneHref } from '#/providers/phone-href';

/** The ways to reach a company or a person, with their links. */
interface Reach {
	readonly email: { readonly href: string; readonly text: string } | null;
	readonly phone: { readonly href: string | null; readonly text: string } | null;
}

/**
 * @param email - An e-mail address.
 * @returns The link that writes to it.
 */
function mailHref(email: string): string {
	return `mailto:${encodeURIComponent(email).replaceAll('%40', '@')}`;
}

/**
 * @param phone - A phone number as typed, if there is one.
 * @param email - An e-mail address, if there is one.
 * @returns Both with their links; a phone number without a digit has none.
 */
function reach(phone: string | null, email: string | null): Reach {
	return {
		email: email === null ? null : { href: mailHref(email), text: email },
		phone: phone === null ? null : { href: phoneHref(phone), text: phone },
	};
}

export type { Reach };
export { reach };
