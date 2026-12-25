import { MailSendError } from '#/mail/mail-send-error';
import type { MailSender, OutgoingMail } from '#/mail/mail-sender';
import { textToHtml } from '#/mail/text-to-html';

// The mail service runs in the EU. Fixed, so that no setting can move it elsewhere.
const SCALEWAY_REGION = 'fr-par';
const ENDPOINT = `https://api.scaleway.com/transactional-email/v1alpha1/regions/${SCALEWAY_REGION}/emails`;
const SENDER_NAME = 'WEGweiser';
const TIMEOUT_MS = 10_000;

/** The account the mails go out from. The key is secret: never logged. */
export interface ScalewayMailConfig {
	readonly from: string;
	readonly projectId: string;
	readonly secretKey: string;
}

/** Sends mail through Scaleway Transactional Email. */
export class ScalewayMailSender implements MailSender {
	public readonly enabled = true;

	public constructor(
		private readonly config: ScalewayMailConfig,
		private readonly fetchFn: typeof fetch = fetch,
	) {}

	/**
	 * @param mail - The mail.
	 * @param options - Options.
	 * @param options.signal - Ends the attempt early.
	 * @throws {MailSendError} When Scaleway does not accept the mail, or not in time.
	 */
	public async send(
		mail: OutgoingMail,
		options: { readonly signal?: AbortSignal } = {},
	): Promise<void> {
		const answer = await this.post(mail, options.signal);
		if (answer?.ok !== true) throw new MailSendError(answer?.status ?? null);
	}

	/**
	 * @param mail - The mail.
	 * @param signal - Ends the attempt early.
	 * @returns The answer, or `null` without one. Its body is never read: it may repeat the address.
	 */
	private async post(mail: OutgoingMail, signal?: AbortSignal): Promise<Response | null> {
		const { from, projectId, secretKey } = this.config;
		const timeout = AbortSignal.timeout(TIMEOUT_MS);
		try {
			return await this.fetchFn(ENDPOINT, {
				body: JSON.stringify({
					from: { email: from, name: SENDER_NAME },
					html: textToHtml(mail.text, mail.locale),
					project_id: projectId,
					subject: mail.subject,
					text: mail.text,
					to: [{ email: mail.to }],
				}),
				headers: { 'Content-Type': 'application/json', 'X-Auth-Token': secretKey },
				method: 'POST',
				signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
			});
		} catch {
			return null;
		}
	}
}
