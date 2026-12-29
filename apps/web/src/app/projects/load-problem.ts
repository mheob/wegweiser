import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	EnvironmentInjector,
	inject,
	input,
} from '@angular/core';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';

/**
 * A load of projects or tasks that failed, with a way to try again. It goes away with a success, and
 * its button with it: the heading `returnTo` takes the focus then.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ProblemAlertComponent, TPipe],
	selector: 'app-load-problem',
	styleUrl: './load-problem.css',
	templateUrl: './load-problem.html',
})
export class LoadProblemComponent {
	public readonly text = input.required<string>();
	/** The id of a focusable heading. */
	public readonly returnTo = input.required<string>();

	private readonly api = inject(ProjectsApi);
	private pressed = false;

	public constructor() {
		// Not the injector of this component: that one is gone by the next render.
		const injector = inject(EnvironmentInjector);
		inject(DestroyRef).onDestroy(() => {
			if (!this.pressed || injector.destroyed) return;
			const id = this.returnTo();
			afterNextRender(
				() => {
					if (document.activeElement !== document.body) return;
					document.querySelector<HTMLElement>(`#${id}`)?.focus();
				},
				// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- an environment injector is an injector
				{ injector },
			);
		});
	}

	protected retry(): void {
		this.pressed = true;
		this.api.reload();
	}
}
