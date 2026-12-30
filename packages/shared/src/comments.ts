// zod/mini with named imports, as in `#/api`.
import { iso, nullable, object, refine, strictObject, uuid, type infer as Infer } from 'zod/mini';

import { personRefSchema } from '#/person-ref';
import { hasText, type RichText, richTextSchema, richTextShapeSchema } from '#/rich-text';

/** A comment on a task or sub-task. */
const commentSchema = object({
	author: personRefSchema,
	/** Without the write limits: what is stored is always readable. */
	body: richTextShapeSchema,
	createdAt: iso.datetime(),
	/** Null until its author changes it. */
	editedAt: nullable(iso.datetime()),
	id: uuid(),
});
type Comment = Infer<typeof commentSchema>;

const notBlank = refine<RichText>(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
	(body: RichText) => hasText(body),
	'must not be blank',
);
const createCommentSchema = strictObject({ body: richTextSchema.check(notBlank) });
type CreateCommentRequest = Infer<typeof createCommentSchema>;

const updateCommentSchema = createCommentSchema;
type UpdateCommentRequest = Infer<typeof updateCommentSchema>;

export type { Comment, CreateCommentRequest, UpdateCommentRequest };
export { commentSchema, createCommentSchema, updateCommentSchema };
