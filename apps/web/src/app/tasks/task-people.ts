import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/** Someone who is responsible for a task, or a role. */
interface TaskPerson {
	readonly id: string;
	readonly name: string;
	/** Whether they can still be chosen. */
	readonly active: boolean;
}

/** The people and roles responsible for a task, with a mark for those who cannot be chosen any more. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-task-people',
	styleUrl: './task-people.css',
	templateUrl: './task-people.html',
})
class TaskPeopleComponent {
	public readonly people = input.required<readonly TaskPerson[]>();
}

export type { TaskPerson };
export { TaskPeopleComponent };
