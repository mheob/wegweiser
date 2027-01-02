/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
	type MessageKey,
	type Translator,
	type WeeklyLog,
	type WeekStatus,
	weeksOfYear,
	weekStatus,
} from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { useOf } from '#/maintenance/week-choice';
import { weeksText } from '#/maintenance/weeks-text';
import { IconComponent } from '#/ui/icon';
import type { StatusMeta } from '#/ui/status';

type Meta = StatusMeta & { readonly labelKey: MessageKey };

const META: Readonly<Record<WeekStatus | 'defect', Meta>> = {
	ahead: { icon: 'calendar', labelKey: 'maintenance.weeks.ahead', variant: 'neutral' },
	confirmed: {
		icon: 'check-circle',
		labelKey: 'maintenance.weeks.stateConfirmed',
		variant: 'success',
	},
	defect: { icon: 'wrench', labelKey: 'maintenance.weeks.stateDefect', variant: 'warning' },
	dropped: { icon: 'x', labelKey: 'maintenance.weeks.stateDropped', variant: 'neutral' },
	inactive: { icon: 'lock', labelKey: 'maintenance.weeks.inactive', variant: 'neutral' },
	missing: { icon: 'x-circle', labelKey: 'maintenance.weeks.stateMissing', variant: 'danger' },
	pending: { icon: 'circle-dashed', labelKey: 'maintenance.weeks.pending', variant: 'info' },
};

/** The calendar weeks of one year, each with its state and a checkbox. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-week-strip',
	styleUrl: './week-strip.css',
	templateUrl: './week-strip.html',
})
class WeekStripComponent {
	/** The Mondays of the chosen weeks. */
	public readonly chosen = input.required<ReadonlySet<string>>();
	public readonly log = input.required<WeeklyLog>();
	/** The day in Berlin. */
	public readonly today = input.required<string>();
	public readonly year = input.required<number>();

	/** The Monday of a week whose checkbox was used. */
	public readonly toggled = output<string>();

	private readonly i18n = inject(I18n);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly cells = computed(() => {
		const log = this.log();
		const today = this.today();
		const chosen = this.chosen();
		const defects = new Set(
			log.marks.filter(({ result }) => result === 'defect').map(({ week }) => week),
		);
		return weeksOfYear(this.year()).map((week) => ({
			checked: chosen.has(week),
			meta: META[defects.has(week) ? 'defect' : weekStatus(week, log, today)],
			name: weeksText([week], this.translator, this.year()),
			usable: useOf(week, log, today) !== null,
			week,
		}));
	});
}

export { WeekStripComponent };
