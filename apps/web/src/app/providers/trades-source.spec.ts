/* oxlint-disable typescript/prefer-readonly-parameter-types -- the test request is mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, computed, isSignal } from '@angular/core';
import { SIGNAL } from '@angular/core/primitives/signals';
import { TestBed } from '@angular/core/testing';
import { API_PATHS, type ListedProvider } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { ProvidersApi } from '#/providers/providers-api';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { TradesSource } from '#/providers/trades-source';

const [ROOFER, GARDENER, , CLEANER] = EXAMPLE_PROVIDERS;
const OFFLINE = { status: 0, statusText: 'Offline' };

describe(TradesSource, () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let source: TradesSource;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
		source = TestBed.inject(TradesSource);
	});

	afterEach(() => {
		http.verify();
	});

	const answer = async (
		providers: readonly ListedProvider[] = EXAMPLE_PROVIDERS,
	): Promise<void> => {
		TestBed.tick();
		http.expectOne(API_PATHS.providers).flush({ providers });
		await TestBed.inject(ApplicationRef).whenStable();
	};

	const state = (): object => ({
		failed: source.failed(),
		known: source.companies('Dach') !== null,
		loading: source.loading(),
	});

	it('asks nothing until it is used, and nothing without the permission', () => {
		TestBed.tick();
		http.expectNone(API_PATHS.providers);
		session.set(ADMIN_ME);

		expect(source.trades()).toStrictEqual([]);
		expect(state()).toStrictEqual({ failed: false, known: false, loading: false });

		source.load(EXAMPLE_PROJECT);
		TestBed.tick();
		http.expectNone(API_PATHS.providers);
	});

	it('does not know the companies of a trade while the list loads', async () => {
		// In a computed, as the pages use it.
		const companies = computed(() => source.companies('winterdienst'));

		expect(companies()).toBeNull();
		expect(source.loading()).toBe(true);

		await answer();

		expect(companies()).toStrictEqual(new Set([GARDENER.id, CLEANER.id]));
		expect(source.loading()).toBe(false);
		expect(source.trades()).toStrictEqual([
			'Dach',
			'Gartenpflege',
			'Heizung',
			'Ölfeuerung',
			'Reinigung',
			'Winterdienst',
		]);
	});

	it('follows a change of a company', async () => {
		source.trades();
		await answer();

		expect(source.companies('Dach')).toStrictEqual(new Set([ROOFER.id]));

		TestBed.inject(ProvidersApi).reload();
		await answer(EXAMPLE_PROVIDERS.map((provider) => ({ ...provider, trades: ['Dach'] })));

		expect(source.companies('Dach')?.size).toBe(EXAMPLE_PROVIDERS.length);
	});

	/** @returns What the signals of the source hold, without reading them anew. */
	const kept = (): string =>
		JSON.stringify(
			Object.values(source)
				.filter((value) => isSignal(value))
				.map((value) => {
					const node: unknown = Reflect.get(value, SIGNAL);
					const held: unknown =
						typeof node === 'object' && node !== null ? Reflect.get(node, 'value') : null;
					return held;
				}),
		);

	it('keeps the trades and no contact details, and nothing without the permission', async () => {
		source.trades();
		source.companies('Dach');
		await answer();
		source.trades();
		source.companies('Dach');

		expect(kept()).toContain('Dach');
		expect(kept()).not.toMatch(/Beispiel Dachbau|example\.org/u);

		session.set(ADMIN_ME);
		TestBed.tick();

		expect(kept()).not.toContain('Dach');
	});

	it('says that it failed, and loads again', async () => {
		source.trades();
		TestBed.tick();
		http.expectOne(API_PATHS.providers).error(new ProgressEvent('error'), OFFLINE);
		await TestBed.inject(ApplicationRef).whenStable();

		expect(state()).toStrictEqual({ failed: true, known: false, loading: false });

		source.load(EXAMPLE_PROJECT);

		expect(state()).toStrictEqual({ failed: false, known: false, loading: true });

		await answer();

		expect(state()).toStrictEqual({ failed: false, known: true, loading: false });
	});
});
