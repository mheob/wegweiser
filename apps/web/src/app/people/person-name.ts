import type { PersonRef, Translator } from '@wegweiser/shared';

/**
 * @param person - A person as the API names them.
 * @param t - The translator of the language shown.
 * @returns The name, or in words that the account was deleted.
 */
function personName(person: Readonly<PersonRef>, t: Translator): string {
	return person.name ?? t('audit.deletedPerson');
}

export { personName };
