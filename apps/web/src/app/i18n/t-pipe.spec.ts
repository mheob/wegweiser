import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { I18n, MESSAGE_LOADER } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { uncachedLoader } from '#/i18n/testing/uncached-loader';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

@Component({
	imports: [TPipe],
	template: `<p>{{ 'roles.board' | t }}</p>`,
})
class Host {}

describe(TPipe, () => {
	beforeEach(() => {
		document.documentElement.lang = 'de';
	});

	it('translates and follows a language switch', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: MESSAGE_LOADER, useValue: uncachedLoader },
			],
		});
		const fixture = TestBed.createComponent(Host);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('p')?.textContent).toBe('Beirat');

		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		expect(host.querySelector('p')?.textContent).toBe('Advisory board');
	});
});
