import stylelint from 'stylelint';
import { describe, expect, it } from 'vite-plus/test';

// oxlint-disable-next-line no-restricted-imports -- the Stylelint config, a `.mjs` file outside `src`
import config from '../stylelint.config.mjs';

async function warningsFor(code: string): Promise<stylelint.Warning[]> {
	const { results } = await stylelint.lint({ code, config });
	return results[0]?.warnings ?? [];
}

describe('style guard', () => {
	it('rejects hex colors', async () => {
		await expect(warningsFor('a { color: #fff; }')).resolves.toContainEqual(
			expect.objectContaining({ rule: 'color-no-hex' }),
		);
	});

	it('rejects px units', async () => {
		await expect(warningsFor('a { padding: 4px; }')).resolves.toContainEqual(
			expect.objectContaining({ rule: 'unit-disallowed-list' }),
		);
	});

	it('accepts px in a media feature, so the breakpoint matches the design', async () => {
		await expect(
			warningsFor('@media (max-width: 960px) { a { padding: var(--space-2); } }'),
		).resolves.toStrictEqual([]);
	});

	it('still rejects px inside a rule within a media query', async () => {
		await expect(
			warningsFor('@media (max-width: 960px) { a { padding: 4px; } }'),
		).resolves.toContainEqual(expect.objectContaining({ rule: 'unit-disallowed-list' }));
	});

	it('rejects named colors', async () => {
		await expect(warningsFor('a { color: red; }')).resolves.toContainEqual(
			expect.objectContaining({ rule: 'color-named' }),
		);
	});

	it('accepts design tokens', async () => {
		await expect(
			warningsFor('a { padding: var(--space-2); color: var(--text); }'),
		).resolves.toStrictEqual([]);
	});
});
