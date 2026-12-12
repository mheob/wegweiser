import { defineConfig } from 'drizzle-kit';

export default defineConfig({
	// Only drizzle-kit's database commands use it; `db:generate` works without it.
	// oxlint-disable-next-line node/no-process-env
	dbCredentials: { url: process.env.DATABASE_URL ?? '' },
	dialect: 'postgresql',
	out: './drizzle',
	schema: './src/db/schema.ts',
});
