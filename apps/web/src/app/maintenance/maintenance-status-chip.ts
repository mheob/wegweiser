/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Attention, MaintenanceDate, MaintenanceEntry, MessageKey } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';
import type { StatusMeta } from '#/ui/status';

/** What one date of an entry shows in the log and in the list. */
type DateStatus =
	| 'appointment_set'
	| 'done'
	| 'dropped'
	| 'hv_done'
	| 'not_done'
	| 'open'
	| 'report_seen';

/** `missing` is for the weeks of a weekly entry. */
type MaintenanceStatus = Attention | DateStatus | 'ended' | 'missing';

type Meta = StatusMeta & { readonly labelKey: MessageKey };

const META: Readonly<Record<MaintenanceStatus, Meta>> = {
	announce: { icon: 'bell', labelKey: 'maintenance.status.announce', variant: 'warning' },
	appointment_missing: {
		icon: 'question',
		labelKey: 'maintenance.status.appointmentMissing',
		variant: 'warning',
	},
	appointment_set: {
		icon: 'calendar',
		labelKey: 'maintenance.status.appointmentSet',
		variant: 'info',
	},
	done: { icon: 'check-circle', labelKey: 'maintenance.status.done', variant: 'success' },
	dropped: { icon: 'x', labelKey: 'maintenance.status.dropped', variant: 'neutral' },
	ended: { icon: 'lock', labelKey: 'maintenance.status.ended', variant: 'neutral' },
	hv_done: { icon: 'check', labelKey: 'maintenance.status.hvDone', variant: 'info' },
	missing: { icon: 'warning', labelKey: 'maintenance.status.missing', variant: 'danger' },
	not_done: { icon: 'x-circle', labelKey: 'maintenance.status.notDone', variant: 'danger' },
	open: { icon: 'circle-dashed', labelKey: 'maintenance.status.open', variant: 'neutral' },
	overdue: { icon: 'clock', labelKey: 'maintenance.status.overdue', variant: 'danger' },
	report_missing: {
		icon: 'document',
		labelKey: 'maintenance.status.reportMissing',
		variant: 'warning',
	},
	report_seen: {
		icon: 'shield-check',
		labelKey: 'maintenance.status.reportSeen',
		variant: 'success',
	},
};

/**
 * "Done according to the HV" and "report seen" are told apart only where a report is expected.
 *
 * @param entry - The entry of the date.
 * @param date - One of its dates.
 * @returns The state it shows.
 */
function dateStatus(
	entry: Pick<MaintenanceEntry, 'reportExpected'>,
	date: Pick<MaintenanceDate, 'appointment' | 'reportSeenAt' | 'state'>,
): DateStatus {
	if (date.state === 'open') return date.appointment === null ? 'open' : 'appointment_set';
	if (date.state !== 'done') return date.state;
	if (!entry.reportExpected) return 'done';
	return date.reportSeenAt === null ? 'hv_done' : 'report_seen';
}

/** A state of the maintenance as a chip with icon and word. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-maintenance-status-chip',
	template: `<span [class]="'wg-chip wg-chip--' + meta().variant">
		<wg-icon [name]="meta().icon" />
		{{ meta().labelKey | t }}
	</span>`,
})
class MaintenanceStatusChipComponent {
	public readonly status = input.required<MaintenanceStatus>();
	protected readonly meta = computed(() => META[this.status()]);
}

export type { DateStatus, MaintenanceStatus };
export { dateStatus, MaintenanceStatusChipComponent };
