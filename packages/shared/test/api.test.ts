import { describe, expect, it } from 'vite-plus/test';

import { API_PATHS, apiErrorSchema, healthResponseSchema } from '../src/index.js';

describe('health response schema', () => {
	it('accepts a healthy response', () => {
		const body = { db: 'ok', status: 'ok', version: 'abc1234' };

		expect(healthResponseSchema.parse(body)).toStrictEqual(body);
	});

	it('rejects an unknown db state', () => {
		expect(() => healthResponseSchema.parse({ db: 'maybe', status: 'ok', version: 'x' })).toThrow();
	});
});

describe('api error schema', () => {
	it('requires an error code', () => {
		expect(apiErrorSchema.parse({ error: 'not_found' })).toStrictEqual({ error: 'not_found' });
		expect(() => apiErrorSchema.parse({})).toThrow();
	});
});

describe('api paths', () => {
	it('keeps all api paths under /api', () => {
		for (const path of Object.values(API_PATHS)) expect(path.startsWith('/api/')).toBe(true);
	});
});
