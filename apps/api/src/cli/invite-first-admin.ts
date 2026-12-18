import { parseArgs } from 'node:util';

import { type INestApplicationContext, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { formatBerlinDate } from '@wegweiser/shared';

import { AppModule } from '#/app.module';
import { logError } from '#/common/error-log';
import { FirstAdminRefusedError } from '#/users/first-admin-refused-error';
import { UsersService } from '#/users/users.service';

// The operator's one-time command (plan 1b, Task 14): it invites the first admin, who then invites
// everyone else. English, like the configuration errors: it is a tool for the operator. Never run
// it in a GitHub workflow: the logs of a public repository are public, and it prints a link that
// signs in as an admin.

const USAGE = 'Usage: pnpm run admin:invite-first -- --name "<full name>" --email <address>';
const FAILED = 'Inviting the first admin failed';

const logger = new Logger('InviteFirstAdmin');

/** The arguments of the command. */
interface FirstAdminArguments {
	readonly name: string;
	readonly email: string;
}

/**
 * Reads `--name` and `--email`.
 *
 * @param argv - The command's arguments.
 * @returns Both values, or `null` when one is missing or another argument is given.
 */
function readArguments(argv: readonly string[]): FirstAdminArguments | null {
	// `pnpm run admin:invite-first -- --name …` passes its `--` on to the command.
	const args = argv[0] === '--' ? argv.slice(1) : [...argv];
	try {
		const { values } = parseArgs({
			args,
			options: { email: { type: 'string' }, name: { type: 'string' } },
			strict: true,
		});
		if (values.name === undefined || values.email === undefined) return null;
		return { email: values.email, name: values.name };
	} catch {
		// An unknown option, a positional argument or an option without a value.
		return null;
	}
}

/**
 * @param error - Why inviting failed.
 * @returns What the operator reads: the fixed text of a refusal, otherwise a fixed text after the
 *   error is logged. Never another error's message: it may hold a query's parameters.
 */
function failureText(error: unknown): string {
	if (error instanceof FirstAdminRefusedError) return error.message;
	logError(logger, FAILED, error);
	return FAILED;
}

/**
 * Invites the first admin and prints the link and its expiry.
 *
 * @param app - The app context.
 * @param input - The person.
 * @param print - Prints one line for the operator.
 * @returns The exit code: 0, or 1 after a message.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Nest's application context, a class
async function invite(
	app: INestApplicationContext,
	input: FirstAdminArguments,
	print: (line: string) => void,
): Promise<number> {
	try {
		const { expiresAt, link } = await app.get(UsersService).inviteFirstAdmin(input);
		print(`Invitation link: ${link}`);
		// An operator tool: it prints the German date format whatever language the person will use.
		print(`Valid until: ${formatBerlinDate(new Date(expiresAt), 'de')}`);
		return 0;
	} catch (error) {
		print(failureText(error));
		return 1;
	}
}

/**
 * The command: reads `--name` and `--email`, invites the first admin and prints the link and its
 * expiry.
 *
 * @param app - The app context.
 * @param argv - The command's arguments.
 * @param print - Prints one line for the operator.
 * @returns The exit code: 0, or 1 after a message (the usage, or why it refused).
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- as above
async function runInviteFirstAdmin(
	app: INestApplicationContext,
	argv: readonly string[],
	print: (line: string) => void,
): Promise<number> {
	const input = readArguments(argv);
	if (input === null) {
		print(USAGE);
		return 1;
	}
	return invite(app, input, print);
}

// `node dist/cli/invite-first-admin.js --name … --email …` (the script `admin:invite-first`).
if (import.meta.main) {
	// Without Nest's start-up lines, which would bury the link.
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
	const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
	try {
		process.exitCode = await runInviteFirstAdmin(app, process.argv.slice(2), (line) => {
			process.stdout.write(`${line}\n`);
		});
	} finally {
		// Ends the database pool, so that the process exits.
		await app.close();
	}
}

export { runInviteFirstAdmin };
