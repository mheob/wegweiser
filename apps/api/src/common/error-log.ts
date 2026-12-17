import type { Logger } from '@nestjs/common';

// How the app logs an error it did not expect, in one place for Nest's routes (`ApiExceptionFilter`)
// and for Better Auth (`auth-logger.ts`, `configure-app.ts`).
//
// Never with its message: Drizzle puts a failed query and its parameters into the message, so a
// password hash or a session token would reach the logs. Nor with the stack as it is: a stack starts
// with the message. A log line names what failed (the error's class and code, and those of its
// causes) and where (the frames of its stack).

// Names and codes are identifiers (`DrizzleQueryError`, `42P01`, `FAILED_TO_GET_SESSION`). A value
// of another shape is left out, so free text never gets through them either.
const IDENTIFIER = /^[\w.-]{1,64}$/u;
// Enough for an API error that wraps a Drizzle error that wraps the driver's error.
const MAX_CAUSES = 3;
// One frame of a V8 stack, ending with its position: `    at fn (/app/file.js:12:3)`.
const FRAME = /^ {4}at \S.*:\d+:\d+\)?$/u;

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
	return identifier(Reflect.get(error, 'name')) ?? 'Error';
}

/**
 * @param error - An error object.
 * @returns Its code: Node's and Postgres' `code`, or the `code` in the body of Better Auth's
 *   `APIError`.
 */
function codeOf(error: object): string | undefined {
	const code = identifier(Reflect.get(error, 'code'));
	if (code !== undefined) return code;
	const body: unknown = Reflect.get(error, 'body');
	return typeof body === 'object' && body !== null
		? identifier(Reflect.get(body, 'code'))
		: undefined;
}

/**
 * Describes an error without its message.
 *
 * @param error - Anything thrown.
 * @returns For example `DrizzleQueryError, caused by DatabaseError 42P01`.
 */
function describeError(error: unknown): string {
	const parts: string[] = [];
	let current: unknown = error;
	while (typeof current === 'object' && current !== null && parts.length < MAX_CAUSES) {
		const code = codeOf(current);
		parts.push(code === undefined ? nameOf(current) : `${nameOf(current)} ${code}`);
		current = Reflect.get(current, 'cause');
	}
	return parts.length === 0 ? 'no error object' : parts.join(', caused by ');
}

/**
 * The frames of an error's stack, without its message. A stack starts with the message, which may
 * span several lines, so a line counts only as a frame of the right shape that is no part of the
 * message: a message line that looks like a frame is left out as well.
 *
 * @param error - Anything thrown.
 * @returns The frames, as V8 wrote them.
 */
function stackFrames(error: unknown): string[] {
	if (typeof error !== 'object' || error === null) return [];
	const stack: unknown = Reflect.get(error, 'stack');
	const message: unknown = Reflect.get(error, 'message');
	if (typeof stack !== 'string') return [];
	const text = typeof message === 'string' ? message : '';
	return stack
		.split('\n')
		.slice(1)
		.filter((line) => FRAME.test(line) && !text.includes(line.trim()));
}

/**
 * @param text - What failed, fixed text.
 * @param error - Anything thrown.
 * @returns The lines `logError` logs.
 */
function details(text: string, error: unknown): string {
	try {
		return [`${text}: ${describeError(error)}`, ...stackFrames(error)].join('\n');
	} catch {
		// A getter that throws, on an object that only claims to be an error.
		return `${text}: an error that cannot be described`;
	}
}

/**
 * Logs an unexpected error: a fixed text, the class and code of the error and its causes, and the
 * frames of its stack. Never its message. Never throws: a log line must not break an answer.
 *
 * @param logger - The logger.
 * @param text - What failed, fixed text.
 * @param error - Anything thrown.
 */
export function logError(logger: Pick<Logger, 'error'>, text: string, error: unknown): void {
	logger.error(details(text, error));
}

/**
 * Describes errors in one line, without their messages and stacks.
 *
 * @param errors - Anything thrown.
 * @returns For example `DrizzleQueryError, caused by DatabaseError 42P01`, one error after another.
 */
export function describeErrors(errors: readonly unknown[]): string {
	try {
		return errors.map((error) => describeError(error)).join('; ');
	} catch {
		return 'errors that cannot be described';
	}
}

/**
 * @param value - A code from outside, such as the `error` of a redirect.
 * @returns The value, if it has the shape of an identifier: never free text, so it may be logged.
 */
export function asIdentifier(value: unknown): string | undefined {
	return identifier(value);
}
