import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_NOTIFICATION_MODE, notificationSettingsRequestSchema } from '#/notifications';

describe('notification settings', () => {
	it('the default mode is daily', () => {
		expect(DEFAULT_NOTIFICATION_MODE).toBe('daily');
	});

	it('rejects an unknown mode', () => {
		expect(() => notificationSettingsRequestSchema.parse({ email: 'weekly' })).toThrow(/email/u);
	});
});
