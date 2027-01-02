// The Drizzle tables of the app: Better Auth's (`auth-tables.ts`) and our own.
// oxlint-disable oxc/no-barrel-file -- drizzle-kit and the Drizzle client read every table from this one module
export * from '#/db/attachment-tables';
export * from '#/db/audit-tables';
export * from '#/db/auth-tables';
export * from '#/db/comment-tables';
export * from '#/db/field-tables';
export * from '#/db/job-tables';
export * from '#/db/maintenance-tables';
export * from '#/db/notification-tables';
export * from '#/db/project-tables';
export * from '#/db/provider-tables';
export * from '#/db/task-tables';
export * from '#/db/user-tables';
