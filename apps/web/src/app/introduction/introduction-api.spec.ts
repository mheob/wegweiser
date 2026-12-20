import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_PATHS, INTRODUCTION_VERSION } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { IntroductionApi } from '#/introduction/introduction-api';

describe(IntroductionApi, () => {
	let http: HttpTestingController;
	let api: IntroductionApi;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(IntroductionApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('puts the current version and answers true on 204', async () => {
		const done = api.record();
		const request = http.expectOne(API_PATHS.meIntroduction);

		expect(request.request.method).toBe('PUT');
		expect(request.request.body).toStrictEqual({ version: INTRODUCTION_VERSION });

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(done).resolves.toBe(true);
	});

	it.each([400, 401, 403, 500])('answers false on %i', async (status) => {
		const done = api.record();

		http.expectOne(API_PATHS.meIntroduction).flush({ error: 'x' }, { status, statusText: 'No' });

		await expect(done).resolves.toBe(false);
	});

	it('answers false without a connection', async () => {
		const done = api.record();

		http.expectOne(API_PATHS.meIntroduction).error(new ProgressEvent('error'));

		await expect(done).resolves.toBe(false);
	});
});
