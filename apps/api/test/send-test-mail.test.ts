import { afterEach, describe, expect, it } from 'vite-plus/test';

import { runSendTestMail } from '#/cli/send-test-mail';
import type { MailSender } from '#/mail/mail-sender';
import { failingMailSender } from '#test/mail-senders';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { createTestApp, type TestApp } from '#test/test-app';

describe('the test mail command', () => {
	let app: TestApp | undefined;

	/**
	 * @param argv - The command's arguments.
	 * @param mailSender - The mail port; default: off.
	 * @returns The exit code and the printed lines.
	 */
	async function run(
		argv: readonly string[],
		mailSender?: MailSender,
	): Promise<{ code: number; lines: string[] }> {
		app = await createTestApp(mailSender === undefined ? {} : { mailSender });
		const lines: string[] = [];
		const code = await runSendTestMail(app, argv, (line) => {
			lines.push(line);
		});
		return { code, lines };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('sends a test mail', async () => {
		const sender = new MemoryMailSender();

		await expect(run(['--', '--to', 'erika@example.org'], sender)).resolves.toStrictEqual({
			code: 0,
			lines: ['Sent.'],
		});
		expect(sender.sent).toStrictEqual([
			{
				kind: 'test',
				locale: 'de',
				subject: 'WEGweiser: Testnachricht',
				text: 'Diese E-Mail prüft den Versand von WEGweiser. Es ist nichts weiter zu tun.',
				to: 'erika@example.org',
			},
		]);
	});

	it('says when mail is off', async () => {
		await expect(run(['--to', 'erika@example.org'])).resolves.toStrictEqual({
			code: 1,
			lines: ['Mail is not configured.'],
		});
	});

	it('says why sending failed', async () => {
		await expect(run(['--to', 'erika@example.org'], failingMailSender(403))).resolves.toStrictEqual(
			{
				code: 1,
				lines: ['Mail delivery failed (status 403)'],
			},
		);
	});

	it.each([[[]], [['--to', 'erika']], [['--to']]])(
		'explains a missing address: %j',
		async (argv: readonly string[]) => {
			const { code, lines } = await run(argv, new MemoryMailSender());

			expect(code).toBe(1);
			expect(lines).toStrictEqual(['Usage: pnpm run mail:test -- --to <address>']);
		},
	);
});
