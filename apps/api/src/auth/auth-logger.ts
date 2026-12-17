import { Logger } from '@nestjs/common';
import type { BetterAuthOptions } from 'better-auth';

// Better Auth logs errors with their message, and Drizzle puts a failed query with its parameters
// into the message: during a database outage a session token or another secret would reach the
// logs. So nothing Better Auth logs is printed as it is. A log line names only what failed: the
// error's name and code, and those of its causes.

const logger = new Logger('BetterAuth');

// Names and codes are identifiers (`DrizzleQueryError`, `42P01`, `FAILED_TO_GET_SESSION`). A value
// of another shape is left out, so free text never gets through them either.
const IDENTIFIER = /^[\w.-]{1,64}$/u;
// Enough for an API error that wraps a Drizzle error that wraps the driver's error.
const MAX_CAUSES = 3;

/**
 * @param value - A name or a code.
 * @returns The value, if it has the shape of an identifier.
 */
function identifier(value: unknown): string | undefined {
	if (typeof value !== 'string' && typeof value !== 'number') return undefined;
	const text = String(value);
	return IDENTIFIER.test(text) ? text : undefined;
}

/**
 * @param error - An error object.
 * @returns Its class, which says more than `name` for errors that keep `Error` there (Drizzle's
 *   `DrizzleQueryError`) or put something else there (the driver's `DatabaseError` has `error`).
 */
function nameOf(error: object): string {
	// Read with care: an object without a prototype has no `constructor`.
	const constructor: unknown = Reflect.get(error, 'constructor');
	const className = typeof constructor === 'function' ? identifier(constructor.name) : undefined;
	if (className !== undefined && className !== 'Object' && className !== 'Error') return className;
	return ('name' in error ? identifier(error.name) : undefined) ?? 'Error';
}

/**
 * @param error - An error object.
 * @returns Its code: Node's and Postgres' `code`, or the `code` in the body of Better Auth's
 *   `APIError`.
 */
function codeOf(error: object): string | undefined {
	const code = 'code' in error ? identifier(error.code) : undefined;
	if (code !== undefined) return code;
	const body = 'body' in error ? error.body : undefined;
	return typeof body === 'object' && body !== null && 'code' in body
		? identifier(body.code)
		: undefined;
}

/**
 * Describes an error without its message: the message may carry a query and its parameters.
 *
 * @param error - Anything thrown.
 * @returns For example `DrizzleQueryError, caused by DatabaseError 42P01`.
 */
export function describeError(error: unknown): string {
	const parts: string[] = [];
	let current: unknown = error;
	while (typeof current === 'object' && current !== null && parts.length < MAX_CAUSES) {
		const code = codeOf(current);
		parts.push(code === undefined ? nameOf(current) : `${nameOf(current)} ${code}`);
		current = 'cause' in current ? current.cause : undefined;
	}
	return parts.length === 0 ? 'no error object' : parts.join(', caused by ');
}

/**
 * Logs an error that escaped Better Auth's handler, the way `authLogger` logs Better Auth's own.
 *
 * @param error - The error.
 */
export function logAuthFailure(error: unknown): void {
	logger.error(`Better Auth failed: ${describeError(error)}`);
}

/**
 * Better Auth's `logger` option: everything Better Auth logs goes through Nest's logger, context
 * `BetterAuth`.
 *
 * - Errors are logged with a fixed text and the name and code of each error argument, never with
 *   the message, which can be an error's message itself.
 * - Everything below an error is dropped. Better Auth warns about each wrong password and unknown
 *   address ("Invalid password", "User not found"), which helps nobody, and the text of a warning
 *   cannot be shown either.
 * - No `level`: with `error`, `warn` or `debug`, Better Auth's router prints the message of every
 *   failed request through its own console logger, past this one.
 */
export const authLogger: NonNullable<BetterAuthOptions['logger']> = {
	log: (level, _message, ...args: readonly unknown[]) => {
		if (level !== 'error') return;
		const errors = args.filter((arg) => typeof arg === 'object' && arg !== null);
		const details =
			errors.length === 0 ? '' : `: ${errors.map((error) => describeError(error)).join('; ')}`;
		logger.error(`Better Auth reported an error${details}`);
	},
};
