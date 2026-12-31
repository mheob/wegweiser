import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TPipe } from '#/i18n/t-pipe';
import { ProvidersApi } from '#/providers/providers-api';
import { reach } from '#/providers/reach';

/**
 * How to reach the company of a field, and the way to its page. Show it only to a person with
 * `providers.manage`: it loads the details, which do not come with the task.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [RouterLink, TPipe],
	selector: 'app-task-field-provider',
	styleUrl: './task-field-provider.css',
	templateUrl: './task-field-provider.html',
})
export class TaskFieldProviderComponent {
	public readonly providerId = input.required<string>();
	public readonly company = input.required<string>();

	private readonly provider = inject(ProvidersApi).provider(this.providerId);
	protected readonly failed = computed(() => this.provider.error() !== undefined);
	protected readonly details = computed(() => {
		if (!this.provider.hasValue()) return null;
		const { email, phone } = this.provider.value();
		return reach(phone, email);
	});
}
