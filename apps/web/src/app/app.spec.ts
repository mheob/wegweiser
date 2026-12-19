import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { assert, describe, expect, it } from 'vite-plus/test';

import { App } from '#/app';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { OverviewPage } from '#/pages/overview-page';

describe(App, () => {
	it('renders only the routed page', async () => {
		TestBed.configureTestingModule({
			providers: [provideFakeSession(null), provideRouter([{ component: OverviewPage, path: '' }])],
		});
		const fixture = TestBed.createComponent(App);
		await TestBed.inject(Router).navigateByUrl('/');
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('h1')?.textContent).toBe('Übersicht');
		expect(host.querySelector('nav')).toBeNull();
	});
});
