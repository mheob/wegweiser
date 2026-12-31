import { afterEveryRender, inject, Injectable, Injector } from '@angular/core';

import { SessionStore } from '#/auth/session-store';

/** The pages a task can be opened from and closed to, apart from its project and a provider. */
const TASK_ORIGINS = ['/', '/meine-aufgaben'] as const;
/** The page of a provider, with its id. */
type ProviderOrigin = `/dienstleister/${string}`;
type TaskOrigin = ProviderOrigin | (typeof TASK_ORIGINS)[number];

const PROVIDER_PAGE = /^\/dienstleister\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu;
const isProviderPage = (from: unknown): from is ProviderOrigin =>
	typeof from === 'string' && PROVIDER_PAGE.test(from);

/** What a link to a task leaves in the history, so that closing the task leads back. */
interface OriginState {
	readonly from: TaskOrigin;
}

/**
 * @param from - The page the link is on, `null` for the project.
 * @returns The state for a link to a task.
 */
const originState = (from: TaskOrigin | null): OriginState | undefined =>
	from === null ? undefined : { from };

/**
 * @param state - The state of a navigation. It comes from the browser's history.
 * @returns The page to return to; `null` for anything that is not one of the known pages.
 */
function originOf(state: unknown): TaskOrigin | null {
	if (typeof state !== 'object' || state === null) return null;
	const from: unknown = Reflect.get(state, 'from');
	if (isProviderPage(from)) return from;
	return TASK_ORIGINS.find((page) => page === from) ?? null;
}

/** The task that was open, for the page it was opened from. */
interface Return {
	readonly account: string | undefined;
	readonly page: TaskOrigin;
	readonly taskId: string;
}

/** Hands the focus from a closed task to its link on the page it was opened from. */
@Injectable({ providedIn: 'root' })
class TaskReturn {
	private readonly session = inject(SessionStore);
	private last: Return | null = null;

	/**
	 * The task route goes away and the page comes next.
	 *
	 * @param page - The page.
	 * @param taskId - The task that was opened there.
	 */
	public leave(page: TaskOrigin, taskId: string): void {
		this.last = { account: this.session.me()?.id, page, taskId };
	}

	/**
	 * Takes the focus back, once, when the page has its tasks. A person who is somewhere else by then
	 * stays there. Call it in the constructor of what shows the tasks.
	 *
	 * @param page - The page.
	 * @param ready - Whether the tasks are there, or will not come.
	 * @param fallback - The id of what takes the focus without a link to the task.
	 * @returns Whether a task that was opened on the page was just closed.
	 */
	public arrive(page: TaskOrigin, ready: () => boolean, fallback: string): boolean {
		const { last } = this;
		this.last = null;
		if (last?.page !== page || last.account !== this.session.me()?.id) return false;
		const watch = afterEveryRender(
			() => {
				if (!ready()) return;
				watch.destroy();
				if (document.activeElement !== document.body) return;
				const link = document.querySelector<HTMLElement>(`#task-link-${last.taskId}`);
				(link ?? document.querySelector<HTMLElement>(`#${fallback}`))?.focus();
			},
			{ injector: inject(Injector) },
		);
		return true;
	}
}

export type { OriginState, TaskOrigin };
export { originOf, originState, TaskReturn };
