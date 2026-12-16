import { describe, expect, it } from 'vite-plus/test';

import { API_PATHS, apiErrorSchema, healthResponseSchema, identityResponseSchema } from '#/index';

describe('health response schema', () => {
	it('accepts a healthy response', () => {
		const body = { db: 'ok', status: 'ok', version: 'abc1234' };

		expect(healthResponseSchema.parse(body)).toStrictEqual(body);
	});

	it('rejects an unknown db state', () => {
		expect(() => healthResponseSchema.parse({ db: 'maybe', status: 'ok', version: 'x' })).toThrow();
	});
});

describe('identity response schema', () => {
	const body = {
		address: 'Musterstraße 1, 12345 Musterstadt',
		contactEmail: 'beirat@example.org',
		logoAlt: 'Logo der WEG Musterstraße 1',
	};

	it('accepts a complete identity', () => {
		expect(identityResponseSchema.parse(body)).toStrictEqual(body);
	});

	it.each(['address', 'contactEmail', 'logoAlt'] as const)('rejects a missing %s', (field) => {
		const { [field]: _omitted, ...rest } = body;

		expect(() => identityResponseSchema.parse(rest)).toThrow();
	});

	it.each(['address', 'contactEmail', 'logoAlt'] as const)('rejects an empty %s', (field) => {
		expect(() => identityResponseSchema.parse({ ...body, [field]: '' })).toThrow();
	});

	it('rejects an invalid e-mail address', () => {
		expect(() => identityResponseSchema.parse({ ...body, contactEmail: 'not-an-email' })).toThrow();
	});
});

describe('api error schema', () => {
	it('requires an error code', () => {
		expect(apiErrorSchema.parse({ error: 'not_found' })).toStrictEqual({ error: 'not_found' });
		expect(() => apiErrorSchema.parse({})).toThrow();
	});
});

describe('api paths', () => {
	it('serves the identity at /api/identity', () => {
		expect(API_PATHS.identity).toBe('/api/identity');
	});

	it('keeps all api paths under /api', () => {
		for (const path of Object.values(API_PATHS)) expect(path.startsWith('/api/')).toBe(true);
	});
});
