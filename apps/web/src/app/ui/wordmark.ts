import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The product name WEGweiser as live text. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'wg-wordmark',
	styleUrl: './wordmark.css',
	templateUrl: './wordmark.html',
})
export class WordmarkComponent {}
