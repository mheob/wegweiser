import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { AppVersion } from './api/app-version';
import { App } from './app';

describe(App, () => {
	beforeEach(async () => {
		await TestBed.configureTestingModule({
			imports: [App],
			providers: [provideRouter([]), { provide: AppVersion, useValue: { version: signal(null) } }],
		}).compileComponents();
	});

	it('renders the WEGweiser wordmark in the shell', async () => {
		const fixture = TestBed.createComponent(App);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('.wg-wordmark')?.textContent).toBe('WEGweiser');
		expect(host.querySelector('.wg-wordmark__weiser')?.textContent).toBe('weiser');
	});
});
