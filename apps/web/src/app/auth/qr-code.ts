/* oxlint-disable typescript/prefer-readonly-parameter-types -- the matrix of `uqr` is mutable */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

import { TPipe } from '#/i18n/t-pipe';

/** Light modules around the code that the QR standard asks for. */
const QUIET_ZONE = 4;

interface Module {
	readonly x: number;
	readonly y: number;
}

/**
 * A QR code as an SVG with one square per dark module. The template draws it: no `innerHTML`, so a
 * strict Content Security Policy and Trusted Types have nothing to forbid.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-qr-code',
	styleUrl: './qr-code.css',
	templateUrl: './qr-code.html',
})
export class QrCodeComponent {
	/** The text the code holds. */
	public readonly value = input.required<string>();

	private readonly matrix = computed(() => encode(this.value()));

	/** The width and the height of the drawing, in modules, with the quiet zone. */
	protected readonly size = computed(() => this.matrix().size + QUIET_ZONE * 2);

	protected readonly modules = computed<readonly Module[]>(() =>
		this.matrix().data.flatMap((row, y) =>
			row.flatMap((dark, x) => (dark ? [{ x: x + QUIET_ZONE, y: y + QUIET_ZONE }] : [])),
		),
	);
}
