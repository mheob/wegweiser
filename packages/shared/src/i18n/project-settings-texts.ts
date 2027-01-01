import { projectSettingsArea } from '#/i18n/messages/de/lazy/project-settings';
import { addGermanTexts } from '#/i18n/translator';

/**
 * Makes the German texts of the project settings known. The settings page calls it in its
 * constructor: that puts the texts into the chunk of the page and keeps them out of the initial bundle.
 */
export function registerProjectSettingsTexts(): void {
	addGermanTexts(projectSettingsArea);
}
