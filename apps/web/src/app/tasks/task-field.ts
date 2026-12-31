/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MAX_FIELD_TEXT, type TaskField } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/** What can be chosen in a field. */
interface FieldOption {
	readonly id: string;
	/** As shown: with a word, if it cannot be chosen anew. */
	readonly text: string;
}

const LINE_BREAKS = /[\n\r\u2028\u2029]+/gu;
/** `maxLength` of an input without a limit. */
const NO_LIMIT = -1;

/**
 * @param control - Where the person pastes.
 * @param text - What they paste.
 */
function insert(control: HTMLInputElement, text: string): void {
	const { maxLength, value } = control;
	const start = control.selectionStart ?? value.length;
	const end = control.selectionEnd ?? value.length;
	const room = maxLength === NO_LIMIT ? text.length : maxLength - value.length + end - start;
	control.setRangeText(text.slice(0, Math.max(room, 0)), start, end, 'end');
}

/**
 * One field of the project on a task: a line of text, a date or a list, with its label and what went
 * wrong. It only shows and reports; `TaskFieldsComponent` keeps what is typed and saves it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-task-field',
	styleUrl: './task-field.css',
	templateUrl: './task-field.html',
})
export class TaskFieldComponent {
	public readonly field = input.required<TaskField>();
	/** The text or the date in the control. */
	public readonly text = input('');
	/** What can be chosen; `null` for a field that is typed in. */
	public readonly options = input<readonly FieldOption[] | null>(null);
	/** The id of the chosen option. */
	public readonly chosen = input<string | null>(null);
	public readonly problem = input<string | null>(null);

	/** The control after every keystroke. */
	public readonly typed = output<HTMLInputElement>();
	/** The control when the typing is over: the field was left, or Enter pressed. */
	public readonly left = output<HTMLInputElement>();
	/** The id of the option, `null` for none. */
	public readonly picked = output<string | null>();

	private readonly i18n = inject(I18n);
	protected readonly maxText = MAX_FIELD_TEXT;
	protected readonly controlId = computed(() => `task-field-${this.field().id}`);
	protected readonly errorId = computed(() =>
		this.problem() === null ? null : `${this.controlId()}-error`,
	);
	protected readonly label = computed(() => {
		const { name, type } = this.field();
		return type === 'amount' ? this.i18n.translate('tasks.fields.amountLabel', { name }) : name;
	});

	protected type(control: EventTarget | null): void {
		if (control instanceof HTMLInputElement) this.typed.emit(control);
	}

	protected leave(control: EventTarget | null): void {
		if (control instanceof HTMLInputElement) this.left.emit(control);
	}

	protected pick(control: EventTarget | null): void {
		if (!(control instanceof HTMLSelectElement)) return;
		this.picked.emit(control.value === '' ? null : control.value);
	}

	/**
	 * The browser would join pasted lines without a blank, which could also make one number of two.
	 *
	 * @param event - The paste.
	 */
	protected paste(event: ClipboardEvent): void {
		const control = event.target;
		const text = event.clipboardData?.getData('text/plain').trim() ?? '';
		const line = text.replaceAll(LINE_BREAKS, ' ');
		if (line === text || !(control instanceof HTMLInputElement)) return;
		event.preventDefault();
		insert(control, line);
		this.typed.emit(control);
	}
}

export type { FieldOption };
