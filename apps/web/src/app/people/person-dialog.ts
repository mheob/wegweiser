/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	Injector,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import type { InviteRequest, Locale, Role, SetRolesRequest } from '@wegweiser/shared';
import {
	DEFAULT_LOCALE,
	inviteRequestSchema,
	roleLabelKey,
	ROLES,
	setRolesRequestSchema,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { LanguageFieldset } from '#/i18n/language-fieldset';
import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

type FieldName = 'email' | 'name' | 'roles';

/**
 * @param issues - The issues of a failed check.
 * @returns The fields of the form they belong to.
 */
function failedFields(
	issues: readonly { readonly path: readonly PropertyKey[] }[],
): ReadonlySet<FieldName> {
	const failed = new Set<FieldName>();
	for (const issue of issues) {
		const field = issue.path[0];
		if (field === 'email' || field === 'name' || field === 'roles') failed.add(field);
	}
	return failed;
}

/**
 * @param data - The submitted form.
 * @param key - The name of the field.
 * @returns The text of the field; empty when the form has no such field.
 */
function textOf(data: FormData, key: string): string {
	const value = data.get(key);
	return typeof value === 'string' ? value : '';
}

/**
 * The invitation of a person (`invite`: name, e-mail address, roles) or the change of their roles
 * (`roles`). An invitation carries the person's language when more than one language is offered; with
 * one, it carries none and the person gets German. It opens as a modal dialog when it is created and reports with `dismissed` when it was
 * closed. The page closes it by removing it after a successful change; a refusal comes back as
 * `problem` and the dialog stays open.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, LanguageFieldset, ProblemAlertComponent, TPipe],
	selector: 'app-person-dialog',
	styleUrl: './person-dialog.css',
	templateUrl: './person-dialog.html',
})
export class PersonDialogComponent {
	public readonly busy = input(false);
	public readonly mode = input.required<'invite' | 'roles'>();
	/** The name of the person whose roles change (mode `roles`). */
	public readonly name = input<string>();
	public readonly problem = input<string | null>(null);
	/** The roles the person has now (mode `roles`). */
	public readonly roles = input<readonly Role[]>([]);

	public readonly dismissed = output();
	public readonly submitted = output<InviteRequest | SetRolesRequest>();

	private readonly injector = inject(Injector);
	private readonly offered = inject(OFFERED_LOCALES_TOKEN);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	protected readonly allRoles = ROLES.map((role) => ({ labelKey: roleLabelKey(role), role }));
	/** The invitation asks for a language only when there is a choice. */
	protected readonly offersLanguage = this.offered.length > 1;
	/** The language of the invited person; German unless it is not offered. */
	protected readonly language = signal<Locale>(
		this.offered.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : (this.offered[0] ?? DEFAULT_LOCALE),
	);
	protected readonly invalid = signal<ReadonlySet<FieldName>>(new Set());
	protected readonly picked = signal<ReadonlySet<Role> | null>(null);
	/** The roles as ticked: the person's own until the first change. */
	protected readonly selected = computed(() => this.picked() ?? new Set(this.roles()));

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected toggle(role: Role, event: Event): void {
		const next = new Set(this.selected());
		if (event.target instanceof HTMLInputElement && event.target.checked) next.add(role);
		else next.delete(role);
		this.picked.set(next);
	}

	protected submit(event: Event): void {
		event.preventDefault();
		if (this.busy()) return;
		const form = new FormData(event.target instanceof HTMLFormElement ? event.target : undefined);
		const { failed, request } = this.check(form);
		this.invalid.set(failed);
		if (request === null)
			afterNextRender(
				() => {
					this.focusFirstProblem();
				},
				{ injector: this.injector },
			);
		else this.submitted.emit(request);
	}

	/**
	 * Checks the form against the schema of the API.
	 *
	 * @param form - The submitted form.
	 * @returns The request, or the fields that failed.
	 */
	private check(form: FormData): {
		readonly failed: ReadonlySet<FieldName>;
		readonly request: InviteRequest | SetRolesRequest | null;
	} {
		// ROLES keeps the order stable, whatever order the boxes were ticked in.
		const roles = ROLES.filter((role) => this.selected().has(role));
		if (this.mode() === 'roles') {
			const parsed = setRolesRequestSchema.safeParse({ roles });
			return parsed.success
				? { failed: new Set(), request: parsed.data }
				: { failed: new Set(['roles']), request: null };
		}
		const parsed = inviteRequestSchema.safeParse({
			email: textOf(form, 'email'),
			...(this.offersLanguage && { locale: this.language() }),
			name: textOf(form, 'name'),
			roles,
		});
		return parsed.success
			? { failed: new Set(), request: parsed.data }
			: { failed: failedFields(parsed.error.issues), request: null };
	}

	/** Moves the focus to the first field with a message, so a keyboard user lands on it. */
	private focusFirstProblem(): void {
		const root = this.dialog().nativeElement;
		const target =
			root.querySelector<HTMLElement>('input[aria-invalid="true"]') ??
			root.querySelector<HTMLElement>('fieldset input');
		target?.focus();
	}

	protected cancel(): void {
		if (!this.busy()) this.dialog().nativeElement.close();
	}

	/**
	 * Esc must not close the dialog while the change runs: its answer would have nowhere to go.
	 *
	 * @param event - The `cancel` event of the dialog.
	 */
	protected keepOpenWhileBusy(event: Event): void {
		if (this.busy()) event.preventDefault();
	}
}
