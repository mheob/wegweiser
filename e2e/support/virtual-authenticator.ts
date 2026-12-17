import type { Page } from '@playwright/test';

/** A virtual authenticator of one page, as Chromium's WebAuthn domain manages it. */
interface VirtualAuthenticator {
	/** Makes the next ceremonies pass or fail the user verification (fingerprint, PIN). */
	readonly setUserVerified: (verified: boolean) => Promise<void>;
}

/**
 * Adds Chromium's virtual WebAuthn authenticator to a page through the DevTools protocol: a platform
 * authenticator (`internal`) with resident keys, as a phone or laptop has. Call it before the page
 * uses WebAuthn; one authenticator per page. All projects run Chromium.
 *
 * @param page - The page.
 * @param options - How the authenticator behaves.
 * @param options.userVerification - Whether it can verify the user and does so (default `true`).
 *   `false` is an authenticator without fingerprint or PIN.
 * @returns The authenticator.
 */
async function addVirtualAuthenticator(
	page: Page,
	{ userVerification = true }: { readonly userVerification?: boolean } = {},
): Promise<VirtualAuthenticator> {
	const session = await page.context().newCDPSession(page);
	await session.send('WebAuthn.enable');
	const { authenticatorId } = await session.send('WebAuthn.addVirtualAuthenticator', {
		options: {
			hasResidentKey: true,
			hasUserVerification: userVerification,
			isUserVerified: userVerification,
			protocol: 'ctap2',
			transport: 'internal',
		},
	});
	return {
		setUserVerified: async (verified) => {
			await session.send('WebAuthn.setUserVerified', {
				authenticatorId,
				isUserVerified: verified,
			});
		},
	};
}

export { type VirtualAuthenticator, addVirtualAuthenticator };
