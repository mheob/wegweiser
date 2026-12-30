/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are mutable arrays */
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { RichInline, RichText } from '@wegweiser/shared';

const DEFAULT_HEADING_OFFSET = 3;
const LOWEST_HEADING = 6;

/**
 * Shows formatted text. Every node and mark becomes its own element and every string is bound as
 * text, so nothing in a document is read as markup.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgTemplateOutlet],
	selector: 'app-rich-text-view',
	styleUrl: './rich-text-view.css',
	templateUrl: './rich-text-view.html',
})
export class RichTextViewComponent {
	public readonly value = input.required<RichText>();
	/** How far a heading of the document moves down, to fit below the headings of the page. */
	public readonly headingOffset = input(DEFAULT_HEADING_OFFSET);

	protected headingLevel(level: number): number {
		return Math.min(level + this.headingOffset(), LOWEST_HEADING);
	}

	protected saysSomething(content: readonly RichInline[] = []): boolean {
		return content.some((inline) => inline.type === 'text' && inline.text.trim() !== '');
	}

	/**
	 * One string, so that the template cannot put space between the parts of a code block.
	 *
	 * @param content - The texts of the code block; none when it is empty.
	 * @returns Them joined.
	 */
	protected codeOf(content: readonly { readonly text: string }[] = []): string {
		return content.map(({ text }) => text).join('');
	}
}
