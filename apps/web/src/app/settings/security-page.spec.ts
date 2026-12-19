import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { assert, describe, expect, it } from 'vite-plus/test';

import { AuthActions } from '#/auth/auth-actions';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideSsoOptions } from '#/auth/testing/fake-sso-options';
import { ScriptedAuthActions } from '#/auth/testing/scripted-auth-actions';
import { I18n } from '#/i18n/i18n';
import { SecurityPage } from '#/settings/security-page';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

describe(SecurityPage, () => {
	it('writes the passkey name and its day in the language shown, and follows a switch', async () => {
		const actions = new ScriptedAuthActions({}, [
			{ createdAt: new Date('2026-12-16T12:00:00Z'), id: 'passkey-1' },
		]);
		TestBed.configureTestingModule({
			providers: [
				{ provide: AuthActions, useValue: actions },
				{ provide: SETTINGS_STORAGE, useValue: null },
				provideFakeSession(BOARD_ME),
				provideRouter([]),
				provideSsoOptions(),
			],
		});
		const fixture = TestBed.createComponent(SecurityPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const row = (): (string | undefined)[] => [
			host.querySelector('.wg-row__title')?.textContent.trim(),
			host.querySelector('.wg-row__meta')?.textContent.trim(),
		];

		expect(row()).toStrictEqual(['Passkey vom 16.12.2026', 'angelegt am 16.12.2026']);

		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		expect(row()).toStrictEqual(['Passkey from 16 December 2026', 'created on 16 December 2026']);
	});

	it('speaks du to a person outside the Beirat', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: AuthActions, useValue: new ScriptedAuthActions() },
				{ provide: SETTINGS_STORAGE, useValue: null },
				provideFakeSession(ADMIN_ME),
				provideRouter([]),
				provideSsoOptions(),
			],
		});
		const fixture = TestBed.createComponent(SecurityPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const hint = (): string | undefined => host.querySelector('.wg-hint')?.textContent.trim();

		expect(hint()).toBe(
			'Es ist nur ein Zugang eingerichtet. Mit einem zweiten kommst du auch hinein, wenn ein Gerät verloren geht.',
		);
	});
});
