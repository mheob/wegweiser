import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { assert, describe, expect, it } from 'vite-plus/test';

import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';

describe(SettingsPage, () => {
	it('shows the stored choice and stores a new one', async () => {
		TestBed.configureTestingModule({
			providers: [{ provide: SETTINGS_STORAGE, useValue: null }, provideRouter([])],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const radios = host.querySelectorAll<HTMLInputElement>('input[type="radio"]');

		expect(radios).toHaveLength(5);
		expect(radios[0]?.checked).toBe(true);

		radios[2]?.click();
		await fixture.whenStable();

		expect(TestBed.inject(SettingsStore).theme()).toBe('dark');
		expect(radios[2]?.checked).toBe(true);
	});
});
