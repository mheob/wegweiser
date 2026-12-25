/* oxlint-disable typescript/prefer-readonly-parameter-types -- the schema types are mutable */
import type { AuditEntry, Role, Translator } from '@wegweiser/shared';
import { AUTO_ANONYMIZE_REASON, roleLabelKey, ROLES } from '@wegweiser/shared';

/**
 * @param roles - The roles of a person.
 * @param t - The translator of the language shown.
 * @returns Their names in the order of the app.
 */
function roleNames(roles: readonly Role[], t: Translator): string {
	if (roles.length === 0) return t('audit.noRole');
	return ROLES.filter((role) => roles.includes(role))
		.map((role) => t(roleLabelKey(role)))
		.join(', ');
}

/**
 * @param entry - An entry of the history.
 * @param t - The translator of the language shown.
 * @returns What happened.
 */
export function auditActionText(entry: AuditEntry, t: Translator): string {
	if (entry.action === 'user.invited') {
		return t('audit.action.user.invited', { roles: roleNames(entry.data.roles, t) });
	}
	if (entry.action === 'user.roles_changed') {
		const { after, before } = entry.data;
		return t('audit.action.user.roles_changed', {
			after: roleNames(after, t),
			before: roleNames(before, t),
		});
	}
	return t(`audit.action.${entry.action}`);
}

/**
 * @param entry - An entry of the history.
 * @param t - The translator of the language shown.
 * @returns Who acted: a person, or the app itself.
 */
export function auditActorText(entry: AuditEntry, t: Translator): string {
	if (entry.actor === null) return t('audit.automatic');
	return entry.actor.name ?? t('audit.deletedPerson');
}

/**
 * @param entry - An entry of the history.
 * @param t - The translator of the language shown.
 * @returns Whom the entry is about.
 */
export function auditSubjectText(entry: AuditEntry, t: Translator): string {
	return entry.subject.name ?? t('audit.deletedPerson');
}

/**
 * @param reason - The reason as stored: what an admin typed, or a code of the app.
 * @param t - The translator of the language shown.
 * @returns The reason; a dash when there is none.
 */
export function auditReasonText(reason: string | null, t: Translator): string {
	if (reason === AUTO_ANONYMIZE_REASON) return t('audit.reason.deactivated3Years');
	return reason ?? '–';
}
