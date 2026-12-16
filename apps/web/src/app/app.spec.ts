import { TestBed } from '@angular/core/testing';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { App } from './app';

describe(App, () => {
	beforeEach(async () => {
		await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
	});

	it('renders the WEGweiser wordmark', async () => {
		const fixture = TestBed.createComponent(App);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('.wg-wordmark')?.textContent).toBe('WEGweiser');
		expect(host.querySelector('.wg-wordmark__weiser')?.textContent).toBe('weiser');
	});
});
