import { API_PATHS } from '@wegweiser/shared';

import { expect, test } from '#support/fixtures';
import { CRON_SECRET, SIGNED_OUT } from '#support/stack';

test.use({ storageState: SIGNED_OUT });

const RETENTION = `${API_PATHS.jobs}/retention`;

test('the job endpoint refuses calls without the secret @smoke', async ({ request }) => {
	const response = await request.get(RETENTION);

	expect(response.status()).toBe(401);
	expect(await response.json()).toStrictEqual({ error: 'unauthenticated' });
});

test('the local stack runs a job with the secret', async ({ request }) => {
	const response = await request.get(RETENTION, {
		headers: { Authorization: `Bearer ${CRON_SECRET}` },
	});

	expect(response.status()).toBe(200);
	expect(await response.json()).toMatchObject({ status: 'succeeded' });
});
