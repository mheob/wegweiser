const DAY_MS = 86_400_000;

/**
 * @param offset - Days from today.
 * @returns That day in Berlin as `yyyy-MM-dd`.
 */
function day(offset: number): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(
		Date.now() + offset * DAY_MS,
	);
}

/**
 * @param value - A day as `yyyy-MM-dd`.
 * @returns It as the app shows it in German.
 */
function shown(value: string): string {
	return value.split('-').toReversed().join('.');
}

export { day, shown };
