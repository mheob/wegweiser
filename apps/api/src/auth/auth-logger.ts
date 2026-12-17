import { Logger } from '@nestjs/common';
import type { SsoProvider } from '@wegweiser/shared';
import type { BetterAuthOptions } from 'better-auth';

import { asIdentifier, describeErrors, logError } from '#/common/error-log';

// Better Auth logs errors with their message, and Drizzle puts a failed query with its parameters
// into the message. So nothing Better Auth logs about an error is printed as it is: `logError` names
// only what failed and where (`common/error-log.ts`).

const logger = new Logger('BetterAuth');

/** Better Auth's `logger` option, with its `log` function. */
type AuthLogger = Required<Pick<NonNullable<BetterAuthOptions['logger']>, 'log'>>;

/** What the logger passes on besides errors. */
interface AuthLoggerOptions {
	/**
	 * Better Auth's warnings: its own text, which reports a wrong setup (a weak secret, a missing
	 * client address for the rate limit) and every wrong password. Off in tests, which sign in with
	 * wrong passwords on purpose.
	 */
	readonly warnings: boolean;
}

/**
 * @param args - The further arguments of a log call.
 * @returns The ones that are objects, such as errors.
 */
function objectsOf(args: readonly unknown[]): unknown[] {
	return args.filter((arg) => typeof arg === 'object' && arg !== null);
}

/**
 * Logs an error that escaped Better Auth's handler, the way `authLogger` logs Better Auth's own.
 *
 * @param error - The error.
 */
export function logAuthFailure(error: unknown): void {
	logError(logger, 'Better Auth failed', error);
}

/**
 * Logs a failed return from Google or Microsoft with Better Auth's code of the failure, such as
 * `account_not_linked` or `state_mismatch`. Better Auth logs it only as an error without text
 * (`createAuthLogger`), so this line tells the cases apart. Never more than provider and code: no
 * e-mail address, no account id, no token and not the URL.
 *
 * @param provider - The provider of the callback, if it is one of the app's.
 * @param code - The `error` of Better Auth's redirect. The provider can put its own text there, so
 *   only a value of an identifier's shape is logged.
 */
export function logSsoFailure(provider: SsoProvider | undefined, code: string): void {
	const readable = asIdentifier(code) ?? 'an unreadable code';
	logger.warn(`SSO callback of ${provider ?? 'an unknown provider'} failed: ${readable}`);
}

/**
 * Better Auth's `logger` option: everything Better Auth logs goes through Nest's logger, context
 * `BetterAuth`.
 *
 * - An error is logged with a fixed text and `logError`'s details of each error argument, never
 *   with the message, which can be an error's message itself (Better Auth's router passes it).
 * - A warning keeps its text: Better Auth's own, at most with values of the configuration. Of its
 *   further arguments only the class and code of an error, never the rest: they can hold a request.
 * - No `level`: with `error`, `warn` or `debug`, Better Auth's router prints the message of every
 *   failed request through its own console logger, past this one. Better Auth's default, `warn`,
 *   passes on warnings and errors.
 *
 * @param options - What to pass on besides errors.
 * @returns The option's value.
 */
export function createAuthLogger(options: AuthLoggerOptions): AuthLogger {
	return {
		log: (level, message, ...args: readonly unknown[]) => {
			const objects = objectsOf(args);
			if (level === 'error') {
				if (objects.length === 0) logger.error('Better Auth reported an error');
				for (const error of objects) logError(logger, 'Better Auth reported an error', error);
				return;
			}
			if (level !== 'warn' || !options.warnings) return;
			logger.warn(objects.length === 0 ? message : `${message} (${describeErrors(objects)})`);
		},
	};
}
