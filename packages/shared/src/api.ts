// `zod/mini` with named imports: the classic build does not tree-shake and would add about 400 kB to
// the web app's bundle.
import { email, enum as zodEnum, minLength, object, string, type infer as Infer } from 'zod/mini';

export const healthResponseSchema = object({
	db: zodEnum(['ok', 'error']),
	status: zodEnum(['ok', 'degraded']),
	version: string(),
});
export type HealthResponse = Infer<typeof healthResponseSchema>;

/** The identity of the WEG, shown in the shell and the footer. Not secret. */
export const identityResponseSchema = object({
	address: string().check(minLength(1)),
	contactEmail: email(),
	logoAlt: string().check(minLength(1)),
});
export type IdentityResponse = Infer<typeof identityResponseSchema>;

export const apiErrorSchema = object({ error: string() });
export type ApiError = Infer<typeof apiErrorSchema>;

export const API_PATHS = { health: '/api/health', identity: '/api/identity' } as const;
