import { maintenanceArea } from '#/i18n/messages/de/lazy/maintenance';
import { addGermanTexts } from '#/i18n/translator';

/**
 * Makes the German texts of the maintenance known. Its pages call it in their constructor: that
 * puts the texts into their chunks and keeps them out of the initial bundle.
 */
export function registerMaintenanceTexts(): void {
	addGermanTexts(maintenanceArea);
}
