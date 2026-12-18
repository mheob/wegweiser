import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';
import { STATUS_META, type StatusKind } from '#/ui/status';

/** A status as a chip with icon and word. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'wg-status-chip',
	templateUrl: './status-chip.html',
})
export class StatusChipComponent {
	public readonly status = input.required<StatusKind>();
	protected readonly meta = computed(() => STATUS_META[this.status()]);
}
