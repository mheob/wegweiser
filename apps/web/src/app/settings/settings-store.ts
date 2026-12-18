import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { isLocale, type Locale } from '@wegweiser/shared';

/** The color theme the user picked. `system` follows the device. */
type ThemePreference = 'dark' | 'light' | 'system';

/** The text size the user picked. */
type TextSize = 'large' | 'normal';

/** The key of the settings in the storage. `public/boot-theme.js` reads the same key. */
const STORAGE_KEY = 'wg.settings';

/**
 * Finds the storage of this device.
 *
 * @returns `localStorage`, or `null` when the browser blocks it.
 */
function deviceStorage(): Storage | null {
	try {
		return localStorage;
	} catch {
		return null;
	}
}

/** Where the settings are kept. `null` means they live only until the page closes. */
const SETTINGS_STORAGE = new InjectionToken<Storage | null>('SETTINGS_STORAGE', {
	factory: deviceStorage,
	providedIn: 'root',
});

/**
 * Narrows a stored value to a theme.
 *
 * @param value - The stored value.
 * @returns Whether it is a valid theme.
 */
function isTheme(value: unknown): value is ThemePreference {
	return value === 'system' || value === 'light' || value === 'dark';
}

/**
 * Narrows a stored value to a text size.
 *
 * @param value - The stored value.
 * @returns Whether it is a valid text size.
 */
function isTextSize(value: unknown): value is TextSize {
	return value === 'normal' || value === 'large';
}

/**
 * The theme, the text size and the language of this device, kept in the storage of the browser.
 * The stored shape is `{ theme, textSize, language }`; `language` is a language code, or `null` to
 * follow the browser.
 */
@Injectable({ providedIn: 'root' })
class SettingsStore {
	private readonly storage = inject(SETTINGS_STORAGE);
	private readonly themeSignal = signal<ThemePreference>('system');
	private readonly textSizeSignal = signal<TextSize>('normal');

	private readonly languageSignal = signal<Locale | null>(null);

	public readonly theme = this.themeSignal.asReadonly();
	public readonly textSize = this.textSizeSignal.asReadonly();
	/** The language this device picked; `null` follows the browser. */
	public readonly language = this.languageSignal.asReadonly();

	public constructor() {
		this.read();
	}

	/**
	 * Picks the theme and keeps it on this device.
	 *
	 * @param theme - The theme to use.
	 */
	public setTheme(theme: ThemePreference): void {
		this.themeSignal.set(theme);
		this.write();
	}

	/**
	 * Picks the text size and keeps it on this device.
	 *
	 * @param textSize - The text size to use.
	 */
	public setTextSize(textSize: TextSize): void {
		this.textSizeSignal.set(textSize);
		this.write();
	}

	/**
	 * Picks the language and keeps it on this device.
	 *
	 * @param language - The language to use, or `null` to follow the browser.
	 */
	public setLanguage(language: Locale | null): void {
		this.languageSignal.set(language);
		this.write();
	}

	/** Loads the stored settings; invalid or unreadable values leave the defaults. */
	private read(): void {
		try {
			const stored: unknown = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? 'null');
			if (typeof stored !== 'object' || stored === null) return;
			const theme: unknown = 'theme' in stored ? stored.theme : undefined;
			const textSize: unknown = 'textSize' in stored ? stored.textSize : undefined;
			if (isTheme(theme)) this.themeSignal.set(theme);
			const language: unknown = 'language' in stored ? stored.language : undefined;
			if (isTextSize(textSize)) this.textSizeSignal.set(textSize);
			if (isLocale(language)) this.languageSignal.set(language);
		} catch {
			// Storage blocked or unreadable: the defaults apply.
		}
	}

	/** Saves the settings; a blocked storage keeps them only for this page. */
	private write(): void {
		try {
			this.storage?.setItem(
				STORAGE_KEY,
				// The key list keeps the order of the boot script's documentation: theme first.
				JSON.stringify(
					{
						language: this.languageSignal(),
						textSize: this.textSizeSignal(),
						theme: this.themeSignal(),
					},
					['theme', 'textSize', 'language'],
				),
			);
		} catch {
			// Storage blocked or full: the choice still applies until the page closes.
		}
	}
}

export { SETTINGS_STORAGE, SettingsStore };
export type { TextSize, ThemePreference };
