/* oxlint-disable vitest/require-hook, node/no-top-level-await, unicorn/no-process-exit -- a program, not a module that tests load; only an exit ends the app's server */
// Runs inside the app container, as standard input of Node (`runMorningJob` in `#support/stack`): a
// second app on the stack's database with mail on, which runs the job of the morning and ends. Its
// mails never leave the process: what would go to the mail service is printed instead. It stands
// alone, because the container has no file of this package.
import process from 'node:process';

const PORT = 8090;
const MAIL_PREFIX = 'Mail: ';
const MAIL_HOST = 'api.scaleway.com';
const LOCAL_HOST = 'localhost';
const MAIN = '/app/api/dist/main.js';
/** From 07:00 in Berlin on the job creates reminders; an hour later to be clear of it. */
const MORNING_HOUR = 8;
const MS_PER_HOUR = 3_600_000;

const hour = Number(
	new Intl.DateTimeFormat('en-GB', {
		hour: 'numeric',
		hourCycle: 'h23',
		timeZone: 'Europe/Berlin',
	}).format(new Date()),
);
// A run at night is moved to the morning of the same day; later the clock is right.
const ahead = Math.max(0, MORNING_HOUR - hour) * MS_PER_HOUR;
const RealDate = Date;
globalThis.Date = new Proxy(RealDate, {
	// The type names one way to call it; at run time all arguments go on.
	construct: (_target, args: [] | [number | string | Date]) =>
		args.length === 0 ? new RealDate(RealDate.now() + ahead) : new RealDate(...args),
});

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
	const url = new URL(input instanceof Request ? input.url : input);
	if (url.hostname === LOCAL_HOST) return realFetch(input, init);
	// Nothing else may leave the process, whatever the app calls one day.
	if (url.hostname !== MAIL_HOST) throw new Error(`No request to ${url.hostname} from here`);
	// One line per mail: JSON has no line break of its own.
	if (typeof init?.body === 'string') process.stdout.write(`${MAIL_PREFIX}${init.body}\n`);
	return new Response('{}');
};

Object.assign(process.env, {
	// Invented values: they only switch mail on.
	MAIL_FROM: 'wegweiser@example.org',
	PORT: String(PORT),
	SCALEWAY_PROJECT_ID: '00000000-0000-4000-8000-000000000000',
	SCALEWAY_SECRET_KEY: 'invented-key-of-the-local-stack',
	SCHEDULER: 'off',
});
await import(MAIN);

const answer = await realFetch(`http://${LOCAL_HOST}:${PORT}/api/jobs/notifications-digest`, {
	headers: { Authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` },
});
const result = await answer.text();
if (!result.includes('"succeeded"')) process.stderr.write(`The job answered ${result}\n`);
process.exit(result.includes('"succeeded"') ? 0 : 1);
