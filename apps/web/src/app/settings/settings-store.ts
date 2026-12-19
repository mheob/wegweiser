import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { isLocale, type Locale } from '@wegweiser/shared';

/** The color theme the user picked. `system` follows the device. */
type ThemePreference = 'dark' | 'light' | 'system';

/** The text size the user picked. */
type TextSize = 'large' | 'normal';

/** Whether the sidebar shows its labels (`expanded`) or only its icons (`collapsed`). */
type SidebarState = 'collapsed' | 'expanded';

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
 * Narrows a stored value to a sidebar state.
 *
 * @param value - The stored value.
 * @returns Whether it is a valid sidebar state.
 */
function isSidebarState(value: unknown): value is SidebarState {
	return value === 'expanded' || value === 'collapsed';
}

/**
 * The theme, the text size, the language and the sidebar state of this device, kept in the storage
 * of the browser. The stored shape is `{ theme, textSize, language, sidebar }`; `language` is a
 * language code, or `null` to follow the browser.
 */
@Injectable({ providedIn: 'root' })
class SettingsStore {
	private readonly storage = inject(SETTINGS_STORAGE);
	private readonly themeSignal = signal<ThemePreference>('system');
	private readonly textSizeSignal = signal<TextSize>('normal');

	private readonly languageSignal = signal<Locale | null>(null);
	private readonly sidebarSignal = signal<SidebarState>('expanded');

	public readonly theme = this.themeSignal.asReadonly();
	public readonly textSize = this.textSizeSignal.asReadonly();
	/** The language this device picked; `null` follows the browser. */
	public readonly language = this.languageSignal.asReadonly();
	/** Whether the sidebar is expanded or collapsed on this device. */
	public readonly sidebar = this.sidebarSignal.asReadonly();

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

	/**
	 * Collapses or expands the sidebar and keeps the choice on this device.
	 *
	 * @param state - The sidebar state to use.
	 */
	public setSidebar(state: SidebarState): void {
		this.sidebarSignal.set(state);
		this.write();
	}

	/** Loads the stored settings; invalid or unreadable values leave the defaults. */
	private read(): void {
		try {
			const stored: unknown = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? 'null');
			if (typeof stored === 'object' && stored !== null) this.apply(stored);
		} catch {
			// Storage blocked or unreadable: the defaults apply.
		}
	}

	/**
	 * Takes the valid values of a stored object; the others leave the defaults.
	 *
	 * @param stored - The parsed storage content.
	 */
	private apply(stored: object): void {
		const theme: unknown = Reflect.get(stored, 'theme');
		const textSize: unknown = Reflect.get(stored, 'textSize');
		const language: unknown = Reflect.get(stored, 'language');
		const sidebar: unknown = Reflect.get(stored, 'sidebar');
		if (isTheme(theme)) this.themeSignal.set(theme);
		if (isTextSize(textSize)) this.textSizeSignal.set(textSize);
		if (isLocale(language)) this.languageSignal.set(language);
		if (isSidebarState(sidebar)) this.sidebarSignal.set(sidebar);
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
						sidebar: this.sidebarSignal(),
						textSize: this.textSizeSignal(),
						theme: this.themeSignal(),
					},
					['theme', 'textSize', 'language', 'sidebar'],
				),
			);
		} catch {
			// Storage blocked or full: the choice still applies until the page closes.
		}
	}
}

export { SETTINGS_STORAGE, SettingsStore };
export type { SidebarState, TextSize, ThemePreference };
