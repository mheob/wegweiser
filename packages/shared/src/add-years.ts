/**
 * The calendar rule of every period in years, forwards and backwards.
 *
 * @param date - The time.
 * @param years - A number of calendar years; negative for the past.
 * @returns The same time of that year; for 29 February in a year without it, 28 February.
 */
export function addYears(date: Readonly<Date>, years: number): Date {
	const moved = new Date(date);
	moved.setUTCFullYear(moved.getUTCFullYear() + years);
	// 29 February rolled into March: day 0 is the last day of the month before.
	if (moved.getUTCMonth() !== date.getUTCMonth()) moved.setUTCDate(0);
	return moved;
}
