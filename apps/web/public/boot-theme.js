// Sets the theme, the text size and the page language before Angular starts, so the first paint
// already uses them (no light flash on a dark system). The app writes `wg.settings`:
// { theme: 'system' | 'light' | 'dark', textSize: 'normal' | 'large', language: 'de' | 'en' | null,
// sidebar: 'expanded' | 'collapsed' }. The sidebar state is read by the app only: the frame exists
// after Angular renders.
// The language is only a hint for `<html lang>`; the app checks it against its own list.
// A file, not an inline script: the Content Security Policy allows only `script-src 'self'`.
{
	/** @type {unknown} */
	let theme = null;
	/** @type {unknown} */
	let textSize = null;
	/** @type {unknown} */
	let language = null;
	try {
		/** @type {unknown} */
		const stored = JSON.parse(localStorage.getItem('wg.settings') ?? 'null');
		if (typeof stored === 'object' && stored !== null) {
			theme = Reflect.get(stored, 'theme');
			textSize = Reflect.get(stored, 'textSize');
			language = Reflect.get(stored, 'language');
		}
	} catch {
		// Storage blocked (private mode) or unreadable: the defaults apply.
	}
	const dark =
		theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
	const root = document.documentElement;
	root.dataset.theme = dark ? 'dark' : 'light';
	if (typeof language === 'string' && /^[a-z]{2}$/u.test(language)) root.lang = language;
	if (textSize === 'large') root.dataset.textsize = 'large';
}
