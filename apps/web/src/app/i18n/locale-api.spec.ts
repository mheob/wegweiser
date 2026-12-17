import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { LocaleApi } from '#/i18n/locale-api';

describe(LocaleApi, () => {
	let http: HttpTestingController;
	let api: LocaleApi;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(LocaleApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('puts the language and answers true on 204', async () => {
		const done = api.save('en');
		const request = http.expectOne(API_PATHS.meLocale);

		expect(request.request.method).toBe('PUT');
		expect(request.request.body).toStrictEqual({ locale: 'en' });

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(done).resolves.toBe(true);
	});

	it('answers false on a refusal', async () => {
		const done = api.save('en');

		http
			.expectOne(API_PATHS.meLocale)
			.flush({ error: 'invalid_request' }, { status: 400, statusText: 'Bad Request' });

		await expect(done).resolves.toBe(false);
	});

	it('answers false on a server error', async () => {
		const done = api.save('en');

		http
			.expectOne(API_PATHS.meLocale)
			.flush('oops', { status: 500, statusText: 'Internal Server Error' });

		await expect(done).resolves.toBe(false);
	});

	it('answers false when the request does not get through', async () => {
		const done = api.save('en');

		http.expectOne(API_PATHS.meLocale).error(new ProgressEvent('error'));

		await expect(done).resolves.toBe(false);
	});

	it('answers false on a success status that is not 204', async () => {
		const done = api.save('en');

		http.expectOne(API_PATHS.meLocale).flush('<html></html>', { status: 200, statusText: 'OK' });

		await expect(done).resolves.toBe(false);
	});
});
