// Sets the theme and the text size before Angular starts, so the first paint already uses them (no
// light flash on a dark system). The settings page writes `wg.settings`:
// { theme: 'system' | 'light' | 'dark', textSize: 'normal' | 'large' }.
// A file, not an inline script: the Content Security Policy allows only `script-src 'self'`.
{
	/** @type {unknown} */
	let theme = null;
	/** @type {unknown} */
	let textSize = null;
	try {
		/** @type {unknown} */
		const stored = JSON.parse(localStorage.getItem('wg.settings') ?? 'null');
		if (typeof stored === 'object' && stored !== null) {
			theme = Reflect.get(stored, 'theme');
			textSize = Reflect.get(stored, 'textSize');
		}
	} catch {
		// Storage blocked (private mode) or unreadable: the defaults apply.
	}
	const dark =
		theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
	const root = document.documentElement;
	root.dataset.theme = dark ? 'dark' : 'light';
	if (textSize === 'large') root.dataset.textsize = 'large';
}
