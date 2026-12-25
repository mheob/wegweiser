import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { NotificationSettingsApi } from '#/settings/notification-settings-api';

const PATH = API_PATHS.notificationSettings;

describe(NotificationSettingsApi, () => {
	let http: HttpTestingController;
	let api: NotificationSettingsApi;

	/**
	 * Answers the first load.
	 *
	 * @param body - What the server sends.
	 */
	async function load(body: object): Promise<void> {
		TestBed.tick();
		http.expectOne(PATH).flush(body);
		await TestBed.inject(ApplicationRef).whenStable();
	}

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(NotificationSettingsApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('parses the settings', async () => {
		await load({ email: 'daily', mailEnabled: false });

		expect(api.settings.value()).toStrictEqual({ email: 'daily', mailEnabled: false });
	});

	it('refuses settings that do not match the schema', async () => {
		await load({ email: 'weekly', mailEnabled: false });

		expect(api.settings.hasValue()).toBe(false);
		expect(api.settings.error()).toBeDefined();
	});

	it('saves a mode and holds it without asking again', async () => {
		await load({ email: 'daily', mailEnabled: true });

		const result = api.save('off');
		const request = http.expectOne(PATH);

		expect(request.request.method).toBe('PUT');
		expect(request.request.body).toStrictEqual({ email: 'off' });

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(api.settings.value()).toStrictEqual({ email: 'off', mailEnabled: true });
	});

	it('returns the error code of a refused save', async () => {
		await load({ email: 'daily', mailEnabled: true });

		const result = api.save('off');
		http
			.expectOne(PATH)
			.flush({ error: 'invalid_request' }, { status: 400, statusText: 'Bad Request' });

		await expect(result).resolves.toStrictEqual({ error: 'invalid_request', ok: false });
		expect(api.settings.value()?.email).toBe('daily');
	});
});
