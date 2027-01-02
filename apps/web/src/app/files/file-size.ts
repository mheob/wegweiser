import { intlTag, type Locale } from '@wegweiser/shared';

/** As the limit counts: 25 MB are 25 × 1024 × 1024 bytes. */
const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;
/** From here on it reads as megabytes. */
const MANY_KILOBYTES = 1000;

/**
 * @param bytes - The size of a file.
 * @param locale - The language shown.
 * @returns The size for people, such as `820 kB` or `1,5 MB`.
 */
export function formatFileSize(bytes: number, locale: Locale): string {
	const large = bytes >= MANY_KILOBYTES * KILOBYTE;
	return new Intl.NumberFormat(intlTag(locale), {
		maximumFractionDigits: large ? 1 : 0,
		style: 'unit',
		unit: large ? 'megabyte' : 'kilobyte',
		unitDisplay: 'short',
	}).format(large ? bytes / MEGABYTE : Math.max(1, bytes / KILOBYTE));
}
