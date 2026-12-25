-- The role the running app connects as (docs/operations.md, "Database roles"). It has no login here:
-- the owner sets login and password, or the init script of the local compose database does.
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wegweiser_app') THEN
		CREATE ROLE wegweiser_app NOLOGIN;
	END IF;
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO wegweiser_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wegweiser_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wegweiser_app;--> statement-breakpoint
-- The same for the tables and sequences that later migrations create.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wegweiser_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO wegweiser_app;--> statement-breakpoint
CREATE FUNCTION wegweiser_reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END
$$;--> statement-breakpoint
-- Every append-only table calls this once, in the migration that creates it.
CREATE FUNCTION wegweiser_make_append_only(target regclass) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
	EXECUTE format(
		'CREATE TRIGGER append_only_row BEFORE UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION wegweiser_reject_change()',
		target
	);
	EXECUTE format(
		'CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION wegweiser_reject_change()',
		target
	);
	EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON %s FROM wegweiser_app', target);
END
$$;
