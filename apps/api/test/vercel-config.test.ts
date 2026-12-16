import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

// The part of `vercel.json` that the delivery on Vercel depends on.
const headerSchema = z.object({ key: z.string(), value: z.string() });
const headerRuleSchema = z.object({ headers: z.array(headerSchema), source: z.string() });
const rewriteSchema = z.object({ destination: z.string(), source: z.string() });
const vercelConfigSchema = z.object({
	git: z.object({ deploymentEnabled: z.boolean() }),
	headers: z.array(headerRuleSchema),
	regions: z.array(z.string()),
	rewrites: z.array(rewriteSchema),
});

const configFile = new URL('../vercel.json', import.meta.url);

/**
 * Reads and checks `apps/api/vercel.json`.
 *
 * @returns The parts of the config the tests look at.
 */
async function readVercelConfig(): Promise<z.infer<typeof vercelConfigSchema>> {
	const text = await readFile(configFile, 'utf8');
	return vercelConfigSchema.parse(JSON.parse(text));
}

describe('vercel.json', () => {
	it('runs functions in Frankfurt only', async () => {
		const { regions } = await readVercelConfig();

		expect(regions).toStrictEqual(['fra1']);
	});

	it('sends deep links to the SPA but never api paths', async () => {
		const { rewrites } = await readVercelConfig();
		const [{ destination, source }] = rewrites;
		// Vercel reads `source` as a path-to-regexp pattern; this one is a plain regular expression.
		const pattern = new RegExp(`^${source}$`, 'u');

		const spaPaths = ['/einstellungen', '/', '/apix'];
		const apiPaths = ['/api', '/api/health', '/api/nope'];

		expect(rewrites).toHaveLength(1);
		expect(destination).toBe('/index.html');
		// Each list keeps only the paths the rewrite gets wrong.
		expect(spaPaths.filter((path) => !pattern.test(path))).toStrictEqual([]);
		expect(apiPaths.filter((path) => pattern.test(path))).toStrictEqual([]);
	});

	it('sets the security headers', async () => {
		const { headers } = await readVercelConfig();

		expect(headers).toContainEqual({
			headers: [
				{ key: 'X-Content-Type-Options', value: 'nosniff' },
				{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
				{ key: 'X-Frame-Options', value: 'DENY' },
			],
			source: '/(.*)',
		});
	});

	it('does not deploy from git', async () => {
		const { git } = await readVercelConfig();

		expect(git.deploymentEnabled).toBe(false);
	});
});
