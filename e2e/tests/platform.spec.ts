import { expect, test } from '@playwright/test';
import { healthResponseSchema, identityResponseSchema } from '@wegweiser/shared';

test('unknown api path returns JSON 404 @smoke', async ({ request }) => {
	const response = await request.get('/api/nope');

	expect(response.status()).toBe(404);
	expect(await response.json()).toEqual({ error: 'not_found' });
});

test('no request leaves the origin @smoke', async ({ page, baseURL }) => {
	if (baseURL === undefined) throw new Error('baseURL is not set');
	const origin = new URL(baseURL).origin;
	const origins = new Set<string>();
	page.on('request', (request) => {
		const url = new URL(request.url());
		// `data:` and `blob:` URLs stay inside the page.
		if (url.protocol === 'http:' || url.protocol === 'https:') origins.add(url.origin);
	});
	await page.goto('/');
	await page.goto('/einstellungen');
	await page.waitForLoadState('networkidle');

	expect([...origins]).toEqual([origin]);
});

test('fonts are self-hosted and load @smoke', async ({ page }) => {
	await page.goto('/');
	const result = await page.evaluate(async () => {
		await document.fonts.ready;
		const declared = [...document.fonts].map((face) => face.family.replaceAll('"', ''));
		return {
			declared,
			garamond: document.fonts.check('italic 700 1rem "EB Garamond"'),
			lato: document.fonts.check('1rem Lato'),
		};
	});

	// `check()` is also true when no `@font-face` matches, so the faces must be declared too.
	expect(result.declared).toContain('Lato');
	expect(result.declared).toContain('EB Garamond');
	expect(result.lato).toBe(true);
	expect(result.garamond).toBe(true);
});

test('health reports ok @smoke', async ({ request }) => {
	const response = await request.get('/api/health');

	expect(response.status()).toBe(200);

	const body = healthResponseSchema.parse(await response.json());

	expect(body.status).toBe('ok');

	const expectedVersion = process.env.EXPECTED_VERSION;
	if (expectedVersion !== undefined && expectedVersion !== '')
		expect(body.version).toBe(expectedVersion);
});

test('identity is served @smoke', async ({ page, request }) => {
	const response = await request.get('/api/identity');

	expect(response.status()).toBe(200);

	// The values differ per environment, so only their shape is checked.
	const body = identityResponseSchema.parse(await response.json());
	await page.goto('/');

	await expect(page.getByRole('contentinfo')).toContainText(body.contactEmail);
});

test('static files carry security headers @smoke', async ({ page }) => {
	const response = await page.goto('/');

	expect(response?.headers()['x-content-type-options']).toBe('nosniff');
});
