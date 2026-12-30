// zod/mini with named imports, as in `#/api`.
import { boolean, nullable, object, string, uuid, type infer as Infer } from 'zod/mini';

// A file of its own: tasks and their comments both name people.

/** A person as tasks and projects show them. */
const personRefSchema = object({
	/** Whether the person may still be chosen. */
	active: boolean(),
	id: uuid(),
	/** Null for an anonymized person. */
	name: nullable(string()),
});
type PersonRef = Infer<typeof personRefSchema>;

export type { PersonRef };
export { personRefSchema };
