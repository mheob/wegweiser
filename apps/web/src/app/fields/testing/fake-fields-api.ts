/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { Provider } from '@angular/core';
import { signal } from '@angular/core';
import type {
	CreateFieldRequest,
	ProjectField,
	ProjectFieldOption,
	SetFieldValueRequest,
	UpdateFieldRequest,
} from '@wegweiser/shared';
import { firstValueFrom, timer } from 'rxjs';

import type { ApiResult } from '#/api/api-result';
import { FieldsApi } from '#/fields/fields-api';
import { EXAMPLE_FIELDS } from '#/fields/testing/example-fields';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

/** How the changes of a story are answered. Without it, they work. */
interface FieldsAnswers {
	/** The refusal of every change. */
	readonly change?: ApiResult<never>;
	/** Called with every value of a task that is sent. */
	readonly sent?: (fieldId: string, request: SetFieldValueRequest) => void;
	/** On how many tasks a field has a value by the time it is deleted, once. */
	readonly usedMeanwhile?: number;
}

/** Longer than a frame. */
const ANSWER_AFTER_MS = 50;

const DONE: ApiResult = { ok: true, value: undefined };

/**
 * @param entries - Fields or options.
 * @param id - One of them.
 * @param changes - Its new name or its new place.
 * @returns All of them after the change.
 */
function changed<T extends { readonly id: string; readonly name: string }>(
	entries: readonly T[],
	id: string,
	changes: UpdateFieldRequest,
): T[] {
	const index = entries.findIndex((entry) => entry.id === id);
	const entry = entries.at(index);
	if (entry === undefined) return [...entries];
	const others = entries.filter((other) => other !== entry);
	const place = changes.index ?? index;
	const renamed = { ...entry, name: changes.name ?? entry.name };
	return [...others.slice(0, place), renamed, ...others.slice(place)];
}

/** A `FieldsApi` for stories: the fields are given, and a change shows after its answer. */
class FakeFieldsApi {
	private readonly list;
	private readonly answers: FieldsAnswers;
	private grown = false;
	private created = 0;

	public constructor(fields: readonly ProjectField[], answers: FieldsAnswers) {
		this.list = signal({ fields: [...fields] });
		this.answers = answers;
	}

	public fields(): object {
		return {
			error: (): undefined => undefined,
			hasValue: (): boolean => true,
			value: this.list.asReadonly(),
		};
	}

	/** @returns The companies that can be chosen, for any project. */
	public providerNames(): object {
		const active = EXAMPLE_PROVIDERS.filter(({ archivedAt }) => archivedAt === null);
		const providers = active.map(({ company, id }) => ({ company, id }));
		return {
			error: (): undefined => undefined,
			hasValue: (): boolean => true,
			value: signal({ providers }).asReadonly(),
		};
	}

	/**
	 * @param _taskId - The task.
	 * @param fieldId - The field.
	 * @param request - Its new value.
	 * @returns The answer, once the page shows the change as with a server. The task of a story does
	 *   not load again.
	 */
	public async setValue(
		_taskId: string,
		fieldId: string,
		request: SetFieldValueRequest,
	): Promise<ApiResult> {
		this.answers.sent?.(fieldId, request);
		await firstValueFrom(timer(ANSWER_AFTER_MS));
		return this.answers.change ?? DONE;
	}

	public async latest(): Promise<ApiResult<readonly ProjectField[]>> {
		await Promise.resolve();
		return { ok: true, value: this.list().fields };
	}

	public async create(_projectId: string, field: CreateFieldRequest): Promise<ApiResult> {
		return this.change((fields) => [
			...fields,
			{ ...field, id: this.newId(), options: [], used: 0 },
		]);
	}

	public async update(id: string, changes: UpdateFieldRequest): Promise<ApiResult> {
		return this.change((fields) => changed(fields, id, changes));
	}

	public async remove(id: string): Promise<ApiResult> {
		const used = this.answers.usedMeanwhile;
		if (used !== undefined && !this.grown) {
			this.grown = true;
			this.list.update(({ fields }) => ({
				fields: fields.map((field) => (field.id === id ? { ...field, used } : field)),
			}));
			await Promise.resolve();
			return { error: 'usage_changed', ok: false };
		}
		return this.change((fields) => fields.filter((field) => field.id !== id));
	}

	public async createOption(fieldId: string, name: string): Promise<ApiResult> {
		const option = { id: this.newId(), name, used: 0 };
		return this.change((fields) =>
			fields.map((field) =>
				field.id === fieldId ? { ...field, options: [...field.options, option] } : field,
			),
		);
	}

	public async updateOption(id: string, changes: UpdateFieldRequest): Promise<ApiResult> {
		return this.changeOptions((options) => changed(options, id, changes));
	}

	public async removeOption(id: string): Promise<ApiResult> {
		return this.changeOptions((options) => options.filter((option) => option.id !== id));
	}

	private newId(): string {
		this.created += 1;
		return `dddddddd-0000-4000-8000-00000000000${String(this.created)}`;
	}

	private async changeOptions(
		next: (options: readonly ProjectFieldOption[]) => ProjectFieldOption[],
	): Promise<ApiResult> {
		return this.change((fields) =>
			fields.map((field) => ({ ...field, options: next(field.options) })),
		);
	}

	private async change(
		next: (fields: readonly ProjectField[]) => ProjectField[],
	): Promise<ApiResult> {
		await Promise.resolve();
		if (this.answers.change !== undefined) return this.answers.change;
		this.show(next);
		return DONE;
	}

	/** @param next - The fields after the reload that follows the answer. */
	private show(next: (fields: readonly ProjectField[]) => ProjectField[]): void {
		setTimeout(() => {
			this.list.update(({ fields }) => ({ fields: next(fields) }));
		}, 0);
	}
}

/**
 * @param fields - The fields of the project.
 * @param answers - The answers of the changes.
 * @returns A provider that puts the fake in place of `FieldsApi`.
 */
function provideFields(
	fields: readonly ProjectField[] = EXAMPLE_FIELDS,
	answers: FieldsAnswers = {},
): Provider {
	return { provide: FieldsApi, useFactory: () => new FakeFieldsApi(fields, answers) };
}

export type { FieldsAnswers };
export { provideFields };
