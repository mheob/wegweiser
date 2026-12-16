import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { AppVersion } from '#/api/app-version';

/** Runs the pending effects, so the resource sends its request. */
function start(): void {
	TestBed.tick();
}

/** Waits until the resource has taken the answer. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(AppVersion, () => {
	let http: HttpTestingController;
	let appVersion: AppVersion;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		appVersion = TestBed.inject(AppVersion);
	});

	afterEach(() => {
		http.verify();
	});

	it('exposes the version from the health endpoint', async () => {
		start();
		http.expectOne(API_PATHS.health).flush({ db: 'ok', status: 'ok', version: 'abc1234' });
		await settle();

		expect(appVersion.version()).toBe('abc1234');
	});

	it('is null when the request fails', async () => {
		start();
		http
			.expectOne(API_PATHS.health)
			.flush(
				{ db: 'error', status: 'degraded', version: 'abc1234' },
				{ status: 503, statusText: 'Service Unavailable' },
			);
		await settle();

		expect(appVersion.version()).toBeNull();
	});

	it('is null when the body does not match the schema', async () => {
		start();
		http.expectOne(API_PATHS.health).flush({ foo: 1 });
		await settle();

		expect(appVersion.version()).toBeNull();
	});
});
