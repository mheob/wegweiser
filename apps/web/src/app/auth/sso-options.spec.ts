import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SsoOptions } from '#/auth/sso-options';

/** Runs the pending effects, so the resource sends its request. */
function start(): void {
	TestBed.tick();
}

/** Waits until the resource has taken the answer. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(SsoOptions, () => {
	let http: HttpTestingController;
	let options: SsoOptions;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		options = TestBed.inject(SsoOptions);
	});

	afterEach(() => {
		http.verify();
	});

	it('offers no provider while the request runs', () => {
		start();

		expect(options.providers()).toStrictEqual([]);

		http.expectOne(API_PATHS.authOptions);
	});

	it('offers the providers the API names', async () => {
		start();
		http.expectOne(API_PATHS.authOptions).flush({ sso: ['google', 'microsoft'] });
		await settle();

		expect(options.providers()).toStrictEqual(['google', 'microsoft']);
	});

	it('offers no provider when the request fails', async () => {
		start();
		http
			.expectOne(API_PATHS.authOptions)
			.flush({ error: 'unavailable' }, { status: 503, statusText: 'Service Unavailable' });
		await settle();

		expect(options.providers()).toStrictEqual([]);
	});

	it('offers no provider when the body does not match the schema', async () => {
		start();
		http.expectOne(API_PATHS.authOptions).flush({ sso: ['github'] });
		await settle();

		expect(options.providers()).toStrictEqual([]);
	});
});
