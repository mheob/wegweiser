/** Stands in the database for a deleted name. Never shown: the api answers `name: null`. */
export const ANONYMIZED_NAME = '[anonymized]';

/**
 * @param userId - The person.
 * @returns An address that keeps the column unique and never receives mail (`.invalid`, RFC 2606).
 */
export function anonymizedEmail(userId: string): string {
	return `geloescht-${userId}@anonymized.invalid`;
}
