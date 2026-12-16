import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { functionConfig } from '#scripts/build-vercel-output';

// `vercel deploy --prebuilt` takes the routes, the headers and the function from our own build
// output (`scripts/build-vercel-output.ts`) and builds nothing, so a build command, rewrites or
// headers here would have no effect. The CLI still reads this file from the Root Directory
// `apps/api` and sends its `regions` with the deployment; Vercel's Git integration reads `git`.
const vercelConfigSchema = z.strictObject({
	$schema: z.string(),
	git: z.strictObject({ deploymentEnabled: z.boolean() }),
	regions: z.array(z.string()),
});

const configFile = new URL('../vercel.json', import.meta.url);

/**
 * Reads and checks `apps/api/vercel.json`.
 *
 * @returns The config.
 */
async function readVercelConfig(): Promise<z.infer<typeof vercelConfigSchema>> {
	const text = await readFile(configFile, 'utf8');
	return vercelConfigSchema.parse(JSON.parse(text));
}

describe('vercel.json', () => {
	it('holds only what a prebuilt deploy still reads', async () => {
		await expect(readVercelConfig()).resolves.toBeDefined();
	});

	it('runs functions in Frankfurt only, like the function of the build output', async () => {
		const { regions } = await readVercelConfig();

		expect(regions).toStrictEqual(['fra1']);
		expect(functionConfig('nodejs26.x').regions).toStrictEqual(regions);
	});

	it('does not deploy from git', async () => {
		const { git } = await readVercelConfig();

		expect(git.deploymentEnabled).toBe(false);
	});
});
