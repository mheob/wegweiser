import { expect, test } from '#support/fixtures';
import { acceptInvitation, setUpPasskey } from '#support/people';
import { ADMIN_STATE, inviteFirstAdmin } from '#support/stack';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

// Signs the first admin in once per run; the projects `desktop` and `phone` start every test with the
// saved state. Never sign this admin out, reset or deactivate them in a test: the session is shared.
test('the first admin sets up a passkey', async ({ page }) => {
	const link = await inviteFirstAdmin();
	await addVirtualAuthenticator(page);

	await acceptInvitation(page, link);
	// The first admin is a member of the board as well: "du".
	await expect(page.getByText('Wie möchtest du dich künftig anmelden?')).toBeVisible();
	await setUpPasskey(page);

	await page.context().storageState({ path: ADMIN_STATE });
});
