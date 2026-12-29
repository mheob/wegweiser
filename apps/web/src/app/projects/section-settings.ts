/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	Injector,
	input,
	signal,
	untracked,
} from '@angular/core';
import {
	type ApiErrorCode,
	createSectionSchema,
	type ProjectDetail,
	type Section,
	updateSectionSchema,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { DeleteSectionDialogComponent } from '#/projects/delete-section-dialog';
import { inTurn } from '#/projects/in-turn';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { type Draft, FieldDraft } from '#/tasks/field-draft';
import { IconComponent } from '#/ui/icon';

/** A section with the number of its tasks. */
interface SectionRow extends Section {
	readonly tasks: number;
}

/** The last row of a list. */
const LAST = -1;

type Direction = 'down' | 'up';

const STEPS: Readonly<Record<Direction, number>> = { down: 1, up: -1 };

/**
 * The sections of a project: add, rename, move and delete them. Writes go to the server one after
 * the other. After a move or a deletion the next move waits for the load that shows it, as the place
 * it sends is only right for the order on screen.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [DeleteSectionDialogComponent, IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-section-settings',
	styleUrl: './project-settings.css',
	templateUrl: './section-settings.html',
})
export class SectionSettingsComponent {
	private readonly api = inject(ProjectsApi);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	public readonly project = input.required<ProjectDetail>();

	private readonly drafts = new Map<string, FieldDraft<string>>();
	private readonly inTurn = inTurn();
	/** After a move or a deletion, until a load shows it: the id of the element that keeps the focus. */
	private readonly pending = signal<string | null>(null);
	private reorderAgreed = false;

	protected readonly newName = signal('');
	protected readonly adding = signal(false);
	protected readonly addProblem = signal<string | null>(null);
	/** A refusal that has no field of its own. */
	protected readonly notice = signal<string | null>(null);
	protected readonly status = signal<string | null>(null);
	/** The section the dialog was opened for, and its place then. */
	private asked: { readonly index: number; readonly section: Section } | null = null;
	private readonly doomedId = signal<string | null>(null);
	protected readonly deleting = signal(false);
	protected readonly deleteProblem = signal<string | null>(null);

	protected readonly rows = computed((): readonly SectionRow[] => {
		const { sections, tasks } = this.project();
		return sections.map(({ id, name }) => ({
			id,
			name,
			tasks: tasks.filter((task) => task.sectionId === id).length,
		}));
	});
	protected readonly doomed = computed(
		() => this.rows().find((row) => row.id === this.doomedId()) ?? null,
	);
	protected readonly targets = computed(() =>
		this.rows().filter((row) => row.id !== this.doomedId()),
	);
	/** The order on screen is about to change. */
	protected readonly reordering = computed(() => this.pending() !== null);

	public constructor() {
		effect(() => {
			const { sections } = this.project();
			untracked(() => {
				for (const { id, name } of sections) this.drafts.get(id)?.loaded(name);
				this.settleOrder();
				this.closeVanished();
			});
		});
	}

	protected name(section: Section): string {
		return this.draft(section.id).shown(section.name);
	}

	protected nameProblem(section: Section): string | null {
		const code = this.draft(section.id).problem();
		if (code === null) return null;
		return code === 'invalid'
			? this.i18n.translate('projects.settings.nameError')
			: this.reason(code);
	}

	protected edit(section: Section, event: Event): void {
		if (event.target instanceof HTMLInputElement) this.draft(section.id).edit(event.target.value);
		this.status.set(null);
	}

	protected async rename(section: Section, event: Event): Promise<void> {
		event.preventDefault();
		const draft = this.draft(section.id);
		const sent = this.takeName(section, draft);
		if (sent === null) return;
		this.status.set(null);
		this.notice.set(null);
		await this.inTurn(async () => {
			const result = await this.api.updateSection(section.id, { name: sent.value });
			if (result.ok) {
				draft.succeeded(sent);
				this.status.set(this.i18n.translate('projects.settings.saved'));
				return;
			}
			draft.refused(sent, result.error);
			// A section that is gone has no row for its message.
			if (result.error === 'not_found') this.report(section.name, result.error);
			this.api.reload();
		});
	}

	/**
	 * @param index - The place of the row.
	 * @param direction - Where it should go.
	 * @returns Whether it cannot go there now.
	 */
	protected blocked(index: number, direction: Direction): boolean {
		const target = index + STEPS[direction];
		return (
			this.project().archived || this.reordering() || target < 0 || target >= this.rows().length
		);
	}

	protected async move(section: Section, index: number, direction: Direction): Promise<void> {
		if (this.blocked(index, direction)) return;
		this.pending.set(`section-${direction}-${section.id}`);
		this.notice.set(null);
		this.status.set(null);
		await this.inTurn(async () => {
			const result = await this.api.updateSection(section.id, {
				index: index + STEPS[direction],
			});
			if (result.ok) {
				this.reorderAgreed = true;
				return;
			}
			this.pending.set(null);
			this.report(section.name, result.error);
			this.api.reload();
		});
	}

	protected typeNew(event: Event): void {
		if (event.target instanceof HTMLInputElement) this.newName.set(event.target.value);
		this.addProblem.set(null);
		this.status.set(null);
	}

	protected async add(event: Event): Promise<void> {
		event.preventDefault();
		const typed = this.newName();
		const name = this.takeNewName(typed);
		if (name === null) return;
		const { id } = this.project();
		this.adding.set(true);
		await this.inTurn(async () => {
			const result = await this.api.createSection(id, name);
			this.adding.set(false);
			if (result.ok) {
				// What was typed meanwhile stays.
				if (this.newName() === typed) this.newName.set('');
				this.status.set(this.i18n.translate('projects.settings.sectionAdded', { name }));
				return;
			}
			this.addProblem.set(this.reason(result.error));
			this.api.reload();
		});
	}

	protected askDelete(section: Section): void {
		if (this.project().archived || this.reordering() || this.rows().length === 1) return;
		this.deleteProblem.set(null);
		this.status.set(null);
		this.notice.set(null);
		this.asked = { index: this.rows().findIndex((row) => row.id === section.id), section };
		this.doomedId.set(section.id);
	}

	protected dismiss(): void {
		this.doomedId.set(null);
	}

	protected async remove(moveTo: string | null): Promise<void> {
		const section = this.doomed();
		if (section === null || this.deleting()) return;
		this.deleting.set(true);
		this.deleteProblem.set(null);
		await this.inTurn(async () => {
			const result = await this.api.deleteSection(section.id, moveTo);
			this.deleting.set(false);
			if (result.ok) {
				this.deleted(section);
				return;
			}
			// A section that is gone takes its dialog along.
			if (result.error === 'not_found') this.report(section.name, result.error);
			this.deleteProblem.set(this.reason(result.error));
			this.api.reload();
		});
	}

	/**
	 * Closes the dialog; the focus goes to the section after the deleted one, or before it.
	 *
	 * @param section - The deleted section, maybe still on screen.
	 */
	private deleted(section: Section): void {
		const rows = this.rows();
		const index = rows.findIndex((row) => row.id === section.id);
		const others = rows.filter((row) => row.id !== section.id);
		const neighbor = others.at(index) ?? others.at(LAST);
		this.doomedId.set(null);
		this.status.set(this.i18n.translate('projects.settings.deleted', { name: section.name }));
		if (neighbor !== undefined) this.awaitOrder(`section-name-${neighbor.id}`);
	}

	/**
	 * The order on screen still has the deleted section: no move until it is gone.
	 *
	 * @param target - The element that takes the focus now and keeps it.
	 */
	private awaitOrder(target: string): void {
		this.focus(target);
		this.pending.set(target);
		this.reorderAgreed = true;
	}

	/**
	 * @param section - The section whose field was submitted.
	 * @param draft - Its field.
	 * @returns The new name to send, or `null` for nothing.
	 */
	private takeName(section: Section, draft: FieldDraft<string>): Draft<string> | null {
		if (this.project().archived) return null;
		const typed = draft.shown(section.name);
		const name = updateSectionSchema.safeParse({ name: typed }).data?.name;
		if (name === undefined) {
			draft.invalid();
			return null;
		}
		if (typed !== name) draft.edit(name);
		return draft.take(section.name);
	}

	/**
	 * @param typed - The field for a new section.
	 * @returns The name to create, or `null` if nothing is to be sent.
	 */
	private takeNewName(typed: string): string | null {
		if (this.project().archived || this.adding()) return null;
		const parsed = createSectionSchema.safeParse({ name: typed });
		this.addProblem.set(parsed.success ? null : this.i18n.translate('projects.settings.nameError'));
		return parsed.success ? parsed.data.name : null;
	}

	private draft(id: string): FieldDraft<string> {
		let draft = this.drafts.get(id);
		if (draft === undefined) {
			draft = new FieldDraft<string>((first, second) => first === second);
			this.drafts.set(id, draft);
		}
		return draft;
	}

	/** The first load after an agreed change of the order: the buttons work again. */
	private settleOrder(): void {
		const target = this.pending();
		if (!this.reorderAgreed || target === null) return;
		this.reorderAgreed = false;
		this.pending.set(null);
		this.focus(target, true);
	}

	/**
	 * Someone else deleted the section the dialog asks about: it closes, the page says so and the
	 * focus goes to the section now in its place.
	 */
	private closeVanished(): void {
		const { asked } = this;
		if (asked === null || this.doomedId() === null || this.doomed() !== null) return;
		if (this.deleting()) return;
		this.doomedId.set(null);
		this.report(asked.section.name, 'not_found');
		const neighbor = this.rows().at(asked.index) ?? this.rows().at(LAST);
		if (neighbor !== undefined) this.focus(`section-name-${neighbor.id}`);
	}

	/**
	 * @param id - The element to focus once the page is rendered.
	 * @param onlyIfLost - Whether a person who is somewhere else by then stays there.
	 */
	private focus(id: string, onlyIfLost = false): void {
		afterNextRender(
			() => {
				if (onlyIfLost && document.activeElement !== document.body) return;
				this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus();
			},
			{ injector: this.injector },
		);
	}

	private reason(code: ApiErrorCode): string {
		return projectsProblemText(code, (key, params) => this.i18n.translate(key, params));
	}

	private report(name: string, code: ApiErrorCode): void {
		this.notice.set(
			this.i18n.translate('projects.settings.refused', { name, reason: this.reason(code) }),
		);
	}
}
