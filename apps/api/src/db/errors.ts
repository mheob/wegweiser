// Postgres' error codes.
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
// Drizzle wraps the driver's error in `cause`; Better Auth's adapter passes it on as it is.
const MAX_CAUSES = 3;

/**
 * Read from the driver's error, which Drizzle keeps as `cause`; node-postgres, Neon and PGlite all
 * name the constraint.
 *
 * @param error - Anything thrown.
 * @param code - Postgres' error code.
 * @param constraint - The constraint's name.
 * @returns Whether the error, or one of its causes, has this code and names that constraint.
 */
function isViolation(error: unknown, code: string, constraint: string): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < MAX_CAUSES; depth += 1) {
		if (typeof current !== 'object' || current === null) return false;
		if (
			Reflect.get(current, 'code') === code &&
			Reflect.get(current, 'constraint') === constraint
		) {
			return true;
		}
		current = Reflect.get(current, 'cause');
	}
	return false;
}

/**
 * @param error - Anything thrown.
 * @param constraint - The constraint's name.
 * @returns Whether an insert or update broke that unique constraint.
 */
function isUniqueViolation(error: unknown, constraint: string): boolean {
	return isViolation(error, UNIQUE_VIOLATION, constraint);
}

/**
 * @param error - Anything thrown.
 * @param constraint - The constraint's name.
 * @returns Whether a change broke that foreign key, also a deletion of what a row refers to.
 */
function isForeignKeyViolation(error: unknown, constraint: string): boolean {
	return isViolation(error, FOREIGN_KEY_VIOLATION, constraint);
}

export { isForeignKeyViolation, isUniqueViolation };
