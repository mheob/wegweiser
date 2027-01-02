import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { formatFileSize } from '#/files/file-size';

describe(formatFileSize, () => {
	it.each([
		[1, '1 kB'],
		[2048, '2 kB'],
		[1_048_575, '1 MB'],
		[1_572_864, '1,5 MB'],
		[MAX_ATTACHMENT_BYTES, '25 MB'],
	])('writes %i bytes as %s', (bytes, text) => {
		expect(formatFileSize(bytes, 'de').replaceAll('\u00A0', ' ')).toBe(text);
	});

	it('follows the language', () => {
		expect(formatFileSize(1_572_864, 'en').replaceAll('\u00A0', ' ')).toBe('1.5 MB');
	});
});
