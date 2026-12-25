// Plain data, without Nest: the build of the Vercel output reads it as well.

/**
 * Every scheduled job. The schedules are cron patterns in UTC. Vercel Cron calls
 * `GET /api/jobs/<name>` (`scripts/build-vercel-output.ts`); elsewhere `InternalScheduler` runs them.
 */
const JOBS = [
	{ name: 'notifications-retry', schedule: '0 */2 * * *' },
	// Both hours that can be 07:00 in Berlin; the job itself knows which one it is.
	{ name: 'notifications-digest', schedule: '0 5,6 * * *' },
	{ name: 'retention', schedule: '0 2 * * *' },
] as const;

type JobName = (typeof JOBS)[number]['name'];

/**
 * The most times a day the jobs may wake the database. Each run keeps Neon awake for about 5 minutes,
 * so 16 a day cost about 10 of the 100 CU-hours a month the free plan includes.
 */
const MAX_DAILY_WAKE_UPS = 16;

const HOURS = 24;
const MAX_MINUTE = 59;
const DAILY = /^(?<minute>\d{1,2}) (?<hours>\*|\*\/\d{1,2}|\d{1,2}(?:,\d{1,2})*) \* \* \*$/u;

/**
 * @param field - The hour field of a pattern: every hour, every nth hour, a list or one hour.
 * @returns The hours it means.
 */
function hoursOf(field: string): number[] {
	if (/^\d/u.test(field)) return field.split(',').map(Number);
	const step = field === '*' ? 1 : Number(field.slice('*/'.length));
	return Array.from({ length: HOURS }, (_value, hour) => hour).filter((hour) => hour % step === 0);
}

/**
 * The times a pattern means.
 *
 * @param schedule - A cron pattern that is the same every day.
 * @returns Its times, `HH:MM`.
 * @throws {Error} For any other pattern.
 */
function timesOf(schedule: string): string[] {
	const { hours = '', minute = '' } = DAILY.exec(schedule)?.groups ?? {};
	const wanted = hours === '' ? [] : hoursOf(hours);
	if (wanted.length === 0 || wanted.some((hour) => hour >= HOURS) || Number(minute) > MAX_MINUTE) {
		throw new Error(`Not a daily pattern: ${schedule}`);
	}
	return wanted.map((hour) => `${String(hour).padStart(2, '0')}:${minute.padStart(2, '0')}`);
}

/**
 * @param jobs - Jobs with their schedules.
 * @returns The times of a day at which at least one of them runs, `HH:MM`, in order.
 * @throws {Error} For a pattern that is not the same every day.
 */
function dailyWakeUps(jobs: readonly { readonly schedule: string }[]): string[] {
	return [...new Set(jobs.flatMap(({ schedule }) => timesOf(schedule)))].toSorted((first, second) =>
		first.localeCompare(second, 'en'),
	);
}

export type { JobName };
export { dailyWakeUps, JOBS, MAX_DAILY_WAKE_UPS };
