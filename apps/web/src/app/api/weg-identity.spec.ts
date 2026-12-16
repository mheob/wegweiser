import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { WegIdentity } from '#/api/weg-identity';

const EXAMPLE = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
	logoAlt: 'Logo der WEG Musterstraße 1',
};

/** Runs the pending effects, so the resource sends its request. */
function start(): void {
	TestBed.tick();
}

/** Waits until the resource has taken the answer. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(WegIdentity, () => {
	let http: HttpTestingController;
	let weg: WegIdentity;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		weg = TestBed.inject(WegIdentity);
	});

	afterEach(() => {
		http.verify();
	});

	it('is null while the request runs', () => {
		start();

		expect(weg.identity()).toBeNull();

		http.expectOne(API_PATHS.identity);
	});

	it('exposes the identity from the identity endpoint', async () => {
		start();
		http.expectOne(API_PATHS.identity).flush(EXAMPLE);
		await settle();

		expect(weg.identity()).toStrictEqual(EXAMPLE);
	});

	it('is null when the request fails', async () => {
		start();
		http
			.expectOne(API_PATHS.identity)
			.flush({ error: 'unavailable' }, { status: 503, statusText: 'Service Unavailable' });
		await settle();

		expect(weg.identity()).toBeNull();
	});

	it('is null when the body does not match the schema', async () => {
		start();
		http.expectOne(API_PATHS.identity).flush({ address: 'x' });
		await settle();

		expect(weg.identity()).toBeNull();
	});
});
