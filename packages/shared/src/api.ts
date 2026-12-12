import { z } from 'zod';

export const healthResponseSchema = z.object({
	db: z.enum(['ok', 'error']),
	status: z.enum(['ok', 'degraded']),
	version: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const apiErrorSchema = z.object({ error: z.string() });
export type ApiError = z.infer<typeof apiErrorSchema>;

export const API_PATHS = { health: '/api/health' } as const;
