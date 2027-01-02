/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// How an entry reads: how often it comes round, and who carries it out.
import type {
	MaintenanceEntry,
	MaintenanceInterval,
	MaintenanceKind,
	MaintenancePerformer,
	MessageKey,
	Translator,
} from '@wegweiser/shared';

const KIND_KEYS: Readonly<Record<MaintenanceKind, MessageKey>> = {
	inspection: 'maintenance.kind.inspection',
	maintenance: 'maintenance.kind.maintenance',
	own_check: 'maintenance.kind.ownCheck',
};

const PERFORMER_KEYS: Readonly<Record<MaintenancePerformer, MessageKey>> = {
	board: 'maintenance.performer.board',
	house_staff: 'maintenance.performer.houseStaff',
	lift_attendants: 'maintenance.performer.liftAttendants',
	property_management: 'maintenance.performer.propertyManagement',
	provider: 'maintenance.performer.provider',
};

/**
 * @param interval - How often an entry comes round.
 * @param t - The translator.
 * @returns It in words, such as "alle 2 Wochen".
 */
function intervalText(interval: MaintenanceInterval, t: Translator): string {
	return interval.unit === 'once'
		? t('maintenance.interval.once')
		: t(`maintenance.interval.${interval.unit}`, { count: interval.count });
}

/**
 * @param entry - An entry.
 * @param t - The translator.
 * @returns The company of its provider, else who carries it out.
 */
function performerText(
	entry: Pick<MaintenanceEntry, 'performer' | 'provider'>,
	t: Translator,
): string {
	return entry.provider?.company ?? t(PERFORMER_KEYS[entry.performer]);
}

export { intervalText, KIND_KEYS, PERFORMER_KEYS, performerText };
