import { mail } from '#/i18n/messages/de/mail';
import { roles } from '#/i18n/messages/de/roles';

/**
 * The German catalog, the source of every key and the fallback of every other language. One file
 * per namespace (the first segment of a key), spread into one object.
 */
export const de = {
	...mail,
	...roles,
} as const;
