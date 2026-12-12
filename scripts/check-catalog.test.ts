import { describe, expect, it } from 'vite-plus/test';

import { checkCatalog } from './check-catalog.ts';

describe(checkCatalog, () => {
	it('accepts catalog and workspace specs', () => {
		const violations = checkCatalog([
			{
				json: { dependencies: { '@wegweiser/shared': 'workspace:*', zod: 'catalog:' } },
				path: 'apps/api/package.json',
			},
		]);

		expect(violations).toStrictEqual([]);
	});

	it('accepts a named catalog', () => {
		const violations = checkCatalog([
			{ json: { devDependencies: { zod: 'catalog:legacy' } }, path: 'package.json' },
		]);

		expect(violations).toStrictEqual([]);
	});

	it('reports a literal range', () => {
		const violations = checkCatalog([
			{ json: { devDependencies: { zod: '^4.0.0' } }, path: 'apps/web/package.json' },
		]);

		expect(violations).toHaveLength(1);
		expect(violations[0]).toContain('apps/web/package.json');
		expect(violations[0]).toContain('zod');
	});

	it('reports a caret on a workspace dependency', () => {
		const violations = checkCatalog([
			{ json: { dependencies: { '@wegweiser/shared': 'workspace:^' } }, path: 'package.json' },
		]);

		expect(violations).toHaveLength(1);
		expect(violations[0]).toContain('@wegweiser/shared');
	});

	it('checks all four dependency fields', () => {
		const violations = checkCatalog([
			{
				json: {
					dependencies: { a: '1.0.0' },
					devDependencies: { b: '1.0.0' },
					optionalDependencies: { d: '1.0.0' },
					peerDependencies: { c: '1.0.0' },
				},
				path: 'package.json',
			},
		]);

		expect(violations).toHaveLength(4);
		expect(violations.join('\n')).toMatch(/c = 1\.0\.0/u);
		expect(violations.join('\n')).toMatch(/d = 1\.0\.0/u);
	});

	it('ignores a manifest without dependencies', () => {
		expect(checkCatalog([{ json: { name: 'x' }, path: 'package.json' }])).toStrictEqual([]);
	});
});
