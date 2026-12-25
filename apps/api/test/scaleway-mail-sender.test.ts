import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { MailSendError } from '#/mail/mail-send-error';
import { MAIL_SENDER, type MailSender, type OutgoingMail } from '#/mail/mail-sender';
import { ScalewayMailSender } from '#/mail/scaleway-mail-sender';
import { textToHtml } from '#/mail/text-to-html';
import { untilAborted } from '#test/mail-senders';
import { createTestApp, type TestApp } from '#test/test-app';

// Invented example values.
const CONFIG = {
	from: 'noreply@example.org',
	projectId: '11111111-1111-4111-8111-111111111111',
	secretKey: 'beispiel-schluessel',
};
const MAIL: OutgoingMail = {
	kind: 'test',
	locale: 'de',
	subject: 'WEGweiser: Testnachricht',
	text: 'Zeile eins',
	to: 'max@example.org',
};

/**
 * @param sending - A mail on its way.
 * @returns The error it failed with.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a promise
async function errorOf(sending: Promise<void>): Promise<unknown> {
	try {
		await sending;
		return null;
	} catch (error) {
		return error;
	}
}

/**
 * @param init - What `fetch` was called with.
 * @param init.body - The body.
 * @returns The body, parsed.
 */
function sentBody(init: Readonly<{ body?: unknown }> | undefined): unknown {
	return typeof init?.body === 'string' ? JSON.parse(init.body) : null;
}

// Stands in for a service that does not answer.
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the signature of `fetch`
const hangingFetch: typeof fetch = async (_url, init) => untilAborted(init?.signal);

describe(ScalewayMailSender, () => {
	it("sends to Scaleway's EU endpoint", async () => {
		const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ emails: [] }));
		await new ScalewayMailSender(CONFIG, fetchFn).send(MAIL);
		const [url, init] = fetchFn.mock.calls[0];

		expect(url).toBe('https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails');
		expect(init).toMatchObject({
			headers: { 'Content-Type': 'application/json', 'X-Auth-Token': 'beispiel-schluessel' },
			method: 'POST',
		});

		expect(sentBody(init)).toStrictEqual({
			from: { email: 'noreply@example.org', name: 'WEGweiser' },
			html: textToHtml('Zeile eins', 'de'),
			project_id: CONFIG.projectId,
			subject: 'WEGweiser: Testnachricht',
			text: 'Zeile eins',
			to: [{ email: 'max@example.org' }],
		});
	});

	it('reports a refused mail without its content', async () => {
		const fetchFn = vi
			.fn<typeof fetch>()
			.mockResolvedValue(new Response('max@example.org is blocked', { status: 400 }));
		const error = await errorOf(new ScalewayMailSender(CONFIG, fetchFn).send(MAIL));

		expect(error).toBeInstanceOf(MailSendError);
		expect(error).toMatchObject({ message: 'Mail delivery failed (status 400)', status: 400 });
	});

	it('reports a network error without its text', async () => {
		const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('max@example.org'));
		const error = await errorOf(new ScalewayMailSender(CONFIG, fetchFn).send(MAIL));

		expect(error).toMatchObject({ message: 'Mail delivery failed (status none)', status: null });
		expect(error).not.toHaveProperty('cause');
	});

	it("gives up when the caller's time is up", async () => {
		const sending = new ScalewayMailSender(CONFIG, hangingFetch).send(MAIL, {
			signal: AbortSignal.timeout(50),
		});

		await expect(errorOf(sending)).resolves.toMatchObject({ status: null });
	});
});

describe('the mail port', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('is Scaleway when the configuration is complete', async () => {
		const mail = {
			from: CONFIG.from,
			scaleway: { projectId: CONFIG.projectId, secretKey: CONFIG.secretKey },
		};
		app = await createTestApp({ config: { mail }, mailSender: 'configured' });

		expect(app.get<MailSender>(MAIL_SENDER)).toBeInstanceOf(ScalewayMailSender);
		expect(app.get<MailSender>(MAIL_SENDER).enabled).toBe(true);
	});

	it('is off without a configuration', async () => {
		app = await createTestApp({ mailSender: 'configured' });

		expect(app.get<MailSender>(MAIL_SENDER).enabled).toBe(false);
	});
});
