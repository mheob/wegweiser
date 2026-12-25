import { parseArgs } from 'node:util';

import { type INestApplicationContext, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DEFAULT_LOCALE, getTranslator } from '@wegweiser/shared';
import { z } from 'zod';

import { AppModule } from '#/app.module';
import { logError } from '#/common/error-log';
import { MailSendError } from '#/mail/mail-send-error';
import { MAIL_SENDER, type MailSender } from '#/mail/mail-sender';

// The operator checks the mail service with it, after the keys are set (docs/operations.md).
// English, like the other operator tools.

const USAGE = 'Usage: pnpm run mail:test -- --to <address>';
const NOT_CONFIGURED = 'Mail is not configured.';
const FAILED = 'Sending the test mail failed';

const logger = new Logger('SendTestMail');

/**
 * Reads `--to`.
 *
 * @param argv - The command's arguments.
 * @returns The address, or `null` when it is missing, not an address, or another argument is given.
 */
function readAddress(argv: readonly string[]): string | null {
	// `pnpm run mail:test -- --to …` passes its `--` on to the command.
	const args = argv[0] === '--' ? argv.slice(1) : [...argv];
	try {
		const { values } = parseArgs({ args, options: { to: { type: 'string' } }, strict: true });
		return z.email().safeParse(values.to).data ?? null;
	} catch {
		// An unknown option, a positional argument or an option without a value.
		return null;
	}
}

/**
 * Sends the test mail.
 *
 * @param mail - The mail port, switched on.
 * @param to - The address.
 * @returns What the operator reads when it failed, or `null`.
 */
async function send(mail: MailSender, to: string): Promise<string | null> {
	const t = await getTranslator(DEFAULT_LOCALE);
	try {
		await mail.send({
			kind: 'test',
			locale: DEFAULT_LOCALE,
			subject: t('notification.test.subject'),
			text: t('notification.test.text'),
			to,
		});
		return null;
	} catch (error) {
		if (error instanceof MailSendError) return error.message;
		logError(logger, FAILED, error);
		return FAILED;
	}
}

/**
 * The command: sends a test mail to `--to`.
 *
 * @param app - The app context.
 * @param argv - The command's arguments.
 * @param print - Prints one line for the operator.
 * @returns The exit code: 0, or 1 after a message.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Nest's application context, a class
async function runSendTestMail(
	app: INestApplicationContext,
	argv: readonly string[],
	print: (line: string) => void,
): Promise<number> {
	const to = readAddress(argv);
	if (to === null) {
		print(USAGE);
		return 1;
	}
	const mail = app.get<MailSender>(MAIL_SENDER);
	const problem = mail.enabled ? await send(mail, to) : NOT_CONFIGURED;
	print(problem ?? 'Sent.');
	return problem === null ? 0 : 1;
}

// `node dist/cli/send-test-mail.js --to …` (the script `mail:test`).
if (import.meta.main) {
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
	const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
	try {
		process.exitCode = await runSendTestMail(app, process.argv.slice(2), (line) => {
			process.stdout.write(`${line}\n`);
		});
	} finally {
		// Ends the database pool, so that the process exits.
		await app.close();
	}
}

export { runSendTestMail };
