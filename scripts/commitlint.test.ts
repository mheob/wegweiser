import { fileURLToPath } from 'node:url';

import lint from '@commitlint/lint';
import load from '@commitlint/load';
import { describe, expect, it } from 'vite-plus/test';

type LintOptions = NonNullable<Parameters<typeof lint>[2]>;

const root = fileURLToPath(new URL('..', import.meta.url));

// Loads the repository's own `commitlint.config.ts`, so the test fails when the config is missing.
async function lintMessage(message: string) {
	const { parserPreset, rules } = await load({}, { cwd: root });

	// The preset's parser options are typed `unknown`, so they are narrowed to what `lint` accepts.
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the preset types it as `unknown`
	const parserOpts = parserPreset?.parserOpts as LintOptions['parserOpts'];

	return lint(message, rules, { parserOpts });
}

describe('commit message style', () => {
	it.each(['feat(api): add health endpoint', 'chore: set up pnpm workspace'])(
		'accepts %s',
		async (message) => {
			const result = await lintMessage(message);

			expect(result.valid).toBe(true);
			expect(result.warnings).toStrictEqual([]);
		},
	);

	it('rejects an upper-case type and description', async () => {
		const result = await lintMessage('Feat: Add thing');

		expect(result.valid).toBe(false);
		expect(result.errors).toStrictEqual(
			expect.arrayContaining([
				expect.objectContaining({ name: 'type-case' }),
				expect.objectContaining({ name: 'subject-case' }),
			]),
		);
	});

	it('rejects a description that ends with a period', async () => {
		const result = await lintMessage('feat: add thing.');

		expect(result.valid).toBe(false);
		expect(result.errors).toStrictEqual(
			expect.arrayContaining([expect.objectContaining({ name: 'subject-full-stop' })]),
		);
	});

	it('rejects a header longer than 72 characters', async () => {
		// 73 characters with a 35-character subject: only the header limit can fire.
		const header = `feat(${'a'.repeat(30)}): ${'b'.repeat(35)}`;
		const result = await lintMessage(header);

		expect(header).toHaveLength(73);
		expect(result.valid).toBe(false);
		expect(result.errors).toHaveLength(1);
		expect(result.errors).toStrictEqual([expect.objectContaining({ name: 'header-max-length' })]);
	});

	it('rejects a description longer than 50 characters', async () => {
		const result = await lintMessage(`feat: ${'a'.repeat(51)}`);

		expect(result.valid).toBe(false);
		expect(result.errors).toStrictEqual(
			expect.arrayContaining([expect.objectContaining({ name: 'subject-max-length' })]),
		);
	});
});
