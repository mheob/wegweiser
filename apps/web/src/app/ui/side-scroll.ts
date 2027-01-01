import {
	afterNextRender,
	computed,
	DestroyRef,
	Directive,
	ElementRef,
	inject,
	signal,
} from '@angular/core';

import { I18n } from '#/i18n/i18n';

/**
 * A wrapper whose one child may be wider than itself. Only while it is, the wrapper takes the focus,
 * so that the keyboard can scroll it, and says what it is for. Else it is no stop and no group that a
 * screen reader would announce.
 */
@Directive({
	host: {
		'[attr.aria-label]': 'label()',
		'[attr.role]': "scrolls() ? 'group' : null",
		'[attr.tabindex]': 'scrolls() ? 0 : null',
	},
	selector: '[appSideScroll]',
})
export class SideScrollDirective {
	private readonly i18n = inject(I18n);
	protected readonly scrolls = signal(false);
	protected readonly label = computed(() =>
		this.scrolls() ? this.i18n.translate('common.sideScroll') : null,
	);

	public constructor() {
		const destroyed = inject(DestroyRef);
		const { nativeElement: wrapper } = inject<ElementRef<HTMLElement>>(ElementRef);
		afterNextRender(() => {
			// Not in a test DOM, which has no layout either.
			if (typeof ResizeObserver === 'undefined') return;
			const observer = new ResizeObserver(() => {
				this.scrolls.set(wrapper.scrollWidth > wrapper.clientWidth);
			});
			observer.observe(wrapper);
			for (const child of wrapper.children) observer.observe(child);
			destroyed.onDestroy(() => {
				observer.disconnect();
			});
		});
	}
}
