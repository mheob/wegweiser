// `zod/mini` with named imports: the classic build does not tree-shake and would add about 400 kB to
// the web app's bundle.
import { enum as zodEnum, object, string, type infer as Infer } from 'zod/mini';

export const healthResponseSchema = object({
	db: zodEnum(['ok', 'error']),
	status: zodEnum(['ok', 'degraded']),
	version: string(),
});
export type HealthResponse = Infer<typeof healthResponseSchema>;

export const apiErrorSchema = object({ error: string() });
export type ApiError = Infer<typeof apiErrorSchema>;

export const API_PATHS = { health: '/api/health' } as const;
