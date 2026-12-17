// Postgres' error code for a unique violation.
const UNIQUE_VIOLATION = '23505';
// Drizzle wraps the driver's error in `cause`; Better Auth's adapter passes it on as it is.
const MAX_CAUSES = 3;

/**
 * Whether an insert or update broke a unique constraint. Read from the driver's error, which Drizzle
 * keeps as `cause`; node-postgres, Neon and PGlite all name the constraint.
 *
 * @param error - Anything thrown.
 * @param constraint - The constraint's name.
 * @returns Whether the error, or one of its causes, is a unique violation of that constraint.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < MAX_CAUSES; depth += 1) {
		if (typeof current !== 'object' || current === null) return false;
		if (
			Reflect.get(current, 'code') === UNIQUE_VIOLATION &&
			Reflect.get(current, 'constraint') === constraint
		) {
			return true;
		}
		current = Reflect.get(current, 'cause');
	}
	return false;
}
