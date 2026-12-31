/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
/** The key code of a key press that belongs to an input method. */
const COMPOSING = 229;

/**
 * @param event - A key press or an input.
 * @returns Whether it belongs to an input method, which composes a character from several keys. Safari
 * sends the key that confirms the character after the composition ended: only its code tells.
 */
function isComposing(event: Event): boolean {
	if (event instanceof InputEvent) return event.isComposing;
	if (!(event instanceof KeyboardEvent)) return false;
	// oxlint-disable-next-line typescript/no-deprecated -- nothing else tells that key press in Safari
	return event.isComposing || event.keyCode === COMPOSING;
}

export { isComposing };
