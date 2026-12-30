/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { Provider } from '@angular/core';
import type { ApiErrorCode, CreatedResponse } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { TasksApi } from '#/tasks/tasks-api';
import { ERIKA } from '#/tasks/testing/example-task';
import { deferred } from '#/tasks/testing/settled';

/** One call of the fake. */
interface TaskCall {
	readonly args: readonly unknown[];
	readonly method:
		| 'addComment'
		| 'complete'
		| 'create'
		| 'delete'
		| 'deleteComment'
		| 'duplicate'
		| 'move'
		| 'reopen'
		| 'update'
		| 'updateComment';
	/** Answers a held call. */
	readonly answer: (refusal: ApiErrorCode | undefined) => void;
}

interface TasksAnswers {
	/** Calls wait until the spec answers them. */
	readonly hold?: boolean;
	/** Every call is refused with this code. */
	readonly refuse?: ApiErrorCode;
	/** Applies a successful call to the data of a story. */
	readonly apply?: (method: TaskCall['method'], args: readonly unknown[]) => void;
}

const CREATED_ID = 'cccccccc-0000-4000-8000-000000000001';

/** A `TasksApi` for stories and specs: it records the calls and answers them. */
class FakeTasksApi {
	public readonly calls: TaskCall[] = [];

	public constructor(private readonly answers: TasksAnswers) {}

	/** @returns Everyone who can be chosen; loaded from the start. */
	public people(): object {
		return {
			error: (): undefined => undefined,
			hasValue: (): boolean => true,
			value: () => ({ people: [ERIKA] }),
		};
	}

	public async create(...args: readonly unknown[]): Promise<ApiResult<CreatedResponse>> {
		const result = await this.call('create', args);
		return result.ok ? { ok: true, value: { id: CREATED_ID } } : result;
	}

	public async duplicate(...args: readonly unknown[]): Promise<ApiResult<CreatedResponse>> {
		const result = await this.call('duplicate', args);
		return result.ok ? { ok: true, value: { id: CREATED_ID } } : result;
	}

	public async complete(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('complete', args);
	}

	public async reopen(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('reopen', args);
	}

	public async move(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('move', args);
	}

	public async update(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('update', args);
	}

	public async delete(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('delete', args);
	}

	public async addComment(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('addComment', args);
	}

	public async updateComment(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('updateComment', args);
	}

	public async deleteComment(...args: readonly unknown[]): Promise<ApiResult> {
		return this.call('deleteComment', args);
	}

	private async call(method: TaskCall['method'], args: readonly unknown[]): Promise<ApiResult> {
		const { apply, hold, refuse } = this.answers;
		const { promise, resolve } = deferred<ApiErrorCode | undefined>();
		this.calls.push({ answer: resolve, args, method });
		if (hold !== true) resolve(refuse);
		const refusal = await promise;
		if (refusal !== undefined) return { error: refusal, ok: false };
		apply?.(method, args);
		return { ok: true, value: undefined };
	}
}

/**
 * @param answers - How the calls are answered.
 * @param created - Receives the fake, so a story or spec can read what it got.
 * @returns A provider that puts the fake in place of `TasksApi`.
 */
function provideTasks(
	answers: TasksAnswers = {},
	created?: (fake: FakeTasksApi) => void,
): Provider {
	return {
		provide: TasksApi,
		useFactory: () => {
			const fake = new FakeTasksApi(answers);
			created?.(fake);
			return fake;
		},
	};
}

export type { FakeTasksApi, TaskCall, TasksAnswers };
export { CREATED_ID, provideTasks };
