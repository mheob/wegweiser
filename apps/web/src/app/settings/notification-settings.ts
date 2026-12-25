import type { ElementRef } from '@angular/core';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	signal,
	viewChildren,
} from '@angular/core';
import type { MessageKey, NotificationMode } from '@wegweiser/shared';

import { InfoHint } from '#/help/info-hint';
import { TPipe } from '#/i18n/t-pipe';
import { NotificationSettingsApi } from '#/settings/notification-settings-api';
import { IconComponent } from '#/ui/icon';

interface Choice {
	readonly descriptionKey: MessageKey;
	readonly labelKey: MessageKey;
	readonly mode: NotificationMode;
}

const CHOICES: readonly Choice[] = [
	{
		descriptionKey: 'settings.notifications.immediate.description',
		labelKey: 'settings.notifications.immediate.label',
		mode: 'immediate',
	},
	{
		descriptionKey: 'settings.notifications.daily.description',
		labelKey: 'settings.notifications.daily.label',
		mode: 'daily',
	},
	{
		descriptionKey: 'settings.notifications.off.description',
		labelKey: 'settings.notifications.off.label',
		mode: 'off',
	},
];

/**
 * The choice of the notifications by e-mail: at once, a daily digest or none. A pick is saved at
 * once. When the server refuses it, the radios show the stored mode again.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, InfoHint, TPipe],
	selector: 'app-notification-settings',
	styleUrl: './notification-settings.css',
	templateUrl: './notification-settings.html',
})
export class NotificationSettings {
	private readonly api = inject(NotificationSettingsApi);
	private readonly radios = viewChildren<ElementRef<HTMLInputElement>>('radio');

	/** The newest pick that is not saved yet. The arrow keys pick every radio they pass. */
	private readonly picked = signal<NotificationMode | null>(null);
	private saving = false;

	private readonly stored = computed(() =>
		this.api.settings.hasValue() ? this.api.settings.value() : null,
	);

	protected readonly choices = CHOICES;
	protected readonly loaded = computed(() => this.stored() !== null);
	protected readonly loadFailed = computed(() => this.api.settings.error() !== undefined);
	protected readonly mailOff = computed(() => this.stored()?.mailEnabled === false);
	protected readonly mode = computed(() => this.picked() ?? this.stored()?.email ?? null);
	protected readonly outcome = signal<'failed' | 'saved' | null>(null);

	/**
	 * Saves a pick. While a save runs, only the newest pick is kept and saved after it, so the server
	 * ends up with what the page shows.
	 *
	 * @param mode - The picked mode.
	 */
	protected async pick(mode: NotificationMode): Promise<void> {
		this.outcome.set(null);
		this.picked.set(mode);
		if (this.saving) return;
		this.saving = true;
		const saved = await this.savePicks(mode);
		this.saving = false;
		this.picked.set(null);
		this.outcome.set(saved ? 'saved' : 'failed');
		this.syncRadios();
	}

	/**
	 * Saves a mode, and then every newer pick that came in while it ran.
	 *
	 * @param first - The first mode to save.
	 * @returns Whether the newest pick is saved.
	 */
	private async savePicks(first: NotificationMode): Promise<boolean> {
		const result = await this.api.save(first);
		const newest = this.picked();
		return newest === null || newest === first ? result.ok : this.savePicks(newest);
	}

	/** Puts the radios on the mode in use: a binding that did not change leaves a refused pick checked. */
	private syncRadios(): void {
		for (const { nativeElement: radio } of this.radios()) {
			radio.checked = radio.value === this.mode();
		}
	}
}
