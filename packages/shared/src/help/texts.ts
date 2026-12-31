import { helpArea } from '#/i18n/messages/de/lazy/help';
import { addGermanTexts } from '#/i18n/translator';

/**
 * Makes the German guides and terms known. Every page that shows one calls it in its constructor:
 * that puts the texts into the chunk of the help pages and keeps them out of the initial bundle.
 */
export function registerHelpTexts(): void {
	addGermanTexts(helpArea);
}
