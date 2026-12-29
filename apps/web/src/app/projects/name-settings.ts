/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	signal,
	untracked,
} from '@angular/core';
import { type ProjectDetail, renameProjectSchema } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { inTurn } from '#/projects/in-turn';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { type Draft, FieldDraft } from '#/tasks/field-draft';
import { IconComponent } from '#/ui/icon';

/** The name of a project. What was typed stays until the server has it, a refusal included. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-name-settings',
	styleUrl: './project-settings.css',
	templateUrl: './name-settings.html',
})
export class NameSettingsComponent {
	private readonly api = inject(ProjectsApi);
	private readonly i18n = inject(I18n);
	public readonly project = input.required<ProjectDetail>();

	private readonly draft = new FieldDraft<string>((first, second) => first === second);
	private readonly inTurn = inTurn();
	protected readonly saved = signal(false);
	protected readonly shown = computed(() => this.draft.shown(this.project().name));
	protected readonly invalid = computed(() => this.draft.problem() === 'invalid');
	protected readonly problem = computed(() => {
		const code = this.draft.problem();
		if (code === null) return null;
		return code === 'invalid'
			? this.i18n.translate('projects.settings.nameError')
			: projectsProblemText(code, (key, params) => this.i18n.translate(key, params));
	});

	public constructor() {
		effect(() => {
			const { name } = this.project();
			untracked(() => {
				this.draft.loaded(name);
			});
		});
	}

	protected edit(event: Event): void {
		if (event.target instanceof HTMLInputElement) this.draft.edit(event.target.value);
		this.saved.set(false);
	}

	protected async submit(event: Event): Promise<void> {
		event.preventDefault();
		const sent = this.take();
		if (sent === null) return;
		const { id } = this.project();
		this.saved.set(false);
		await this.inTurn(async () => {
			const result = await this.api.rename(id, sent.value);
			if (result.ok) {
				this.draft.succeeded(sent);
				this.saved.set(true);
				return;
			}
			this.draft.refused(sent, result.error);
			// The refusal may mean that the project changed under this page.
			this.api.reload();
		});
	}

	/** @returns The new name to send, or `null` for nothing. */
	private take(): Draft<string> | null {
		const { archived, name } = this.project();
		if (archived) return null;
		const typed = this.draft.shown(name);
		const parsed = renameProjectSchema.safeParse({ name: typed });
		if (!parsed.success) {
			this.draft.invalid();
			return null;
		}
		// Only what was typed is trimmed: a field nobody touched has nothing to send.
		if (typed !== parsed.data.name) this.draft.edit(parsed.data.name);
		return this.draft.take(name);
	}
}
