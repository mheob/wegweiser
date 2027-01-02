CREATE TABLE "maintenance_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "maintenance_week_periods" (
	"entry_id" uuid NOT NULL,
	"from_week" date NOT NULL,
	"to_week" date,
	CONSTRAINT "maintenance_week_periods_entry_id_from_week_pk" PRIMARY KEY("entry_id","from_week"),
	CONSTRAINT "maintenance_week_periods_from_week_check" CHECK (extract(isodow from "maintenance_week_periods"."from_week") = 1),
	CONSTRAINT "maintenance_week_periods_to_week_check" CHECK (extract(isodow from "maintenance_week_periods"."to_week") = 1 and "maintenance_week_periods"."to_week" >= "maintenance_week_periods"."from_week")
);
--> statement-breakpoint
CREATE TABLE "maintenance_weeks" (
	"entry_id" uuid NOT NULL,
	"week" date NOT NULL,
	"state" text NOT NULL,
	"result" text,
	"note" text,
	"reason" text,
	"confirmation_id" uuid,
	"marked_by" uuid NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "maintenance_weeks_entry_id_week_pk" PRIMARY KEY("entry_id","week"),
	CONSTRAINT "maintenance_weeks_week_check" CHECK (extract(isodow from "maintenance_weeks"."week") = 1),
	CONSTRAINT "maintenance_weeks_state_check" CHECK ("maintenance_weeks"."state" in ('confirmed', 'dropped') and case when "maintenance_weeks"."state" = 'confirmed'
				then num_nonnulls("maintenance_weeks"."result", "maintenance_weeks"."confirmation_id") = 2 and "maintenance_weeks"."reason" is null
				else num_nonnulls("maintenance_weeks"."result", "maintenance_weeks"."note", "maintenance_weeks"."confirmation_id") = 0 and "maintenance_weeks"."reason" is not null end),
	CONSTRAINT "maintenance_weeks_result_check" CHECK ("maintenance_weeks"."result" in ('no_findings', 'defect')),
	CONSTRAINT "maintenance_weeks_defect_check" CHECK ("maintenance_weeks"."result" <> 'defect' or "maintenance_weeks"."note" is not null)
);
--> statement-breakpoint
ALTER TABLE "maintenance_files" ALTER COLUMN "date_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "maintenance_files" ADD COLUMN "confirmation_id" uuid;--> statement-breakpoint
ALTER TABLE "maintenance_confirmations" ADD CONSTRAINT "maintenance_confirmations_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_confirmations" ADD CONSTRAINT "maintenance_confirmations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_week_periods" ADD CONSTRAINT "maintenance_week_periods_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_weeks" ADD CONSTRAINT "maintenance_weeks_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_weeks" ADD CONSTRAINT "maintenance_weeks_confirmation_id_maintenance_confirmations_id_fk" FOREIGN KEY ("confirmation_id") REFERENCES "public"."maintenance_confirmations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_weeks" ADD CONSTRAINT "maintenance_weeks_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "maintenance_confirmations_entry_id_idx" ON "maintenance_confirmations" USING btree ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "maintenance_week_periods_open_idx" ON "maintenance_week_periods" USING btree ("entry_id") WHERE "maintenance_week_periods"."to_week" is null;--> statement-breakpoint
CREATE INDEX "maintenance_weeks_confirmation_id_idx" ON "maintenance_weeks" USING btree ("confirmation_id");--> statement-breakpoint
ALTER TABLE "maintenance_files" ADD CONSTRAINT "maintenance_files_confirmation_id_maintenance_confirmations_id_fk" FOREIGN KEY ("confirmation_id") REFERENCES "public"."maintenance_confirmations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "maintenance_files_confirmation_id_idx" ON "maintenance_files" USING btree ("confirmation_id","created_at");--> statement-breakpoint
ALTER TABLE "maintenance_files" ADD CONSTRAINT "maintenance_files_owner_check" CHECK (num_nonnulls("maintenance_files"."date_id", "maintenance_files"."confirmation_id") = 1);--> statement-breakpoint
-- Custom SQL: weekly entries from before have single dates. They are checked by weeks from now on: one
-- in use from the week of its open date, which goes. Closed dates stay as history.
INSERT INTO "maintenance_week_periods" ("entry_id", "from_week")
SELECT d."entry_id", date_trunc('week', d."due")::date
FROM "maintenance_dates" d
JOIN "maintenance_entries" e ON e."id" = d."entry_id"
WHERE e."interval_unit" = 'week' AND e."interval_count" = 1 AND e."ended_at" IS NULL AND d."state" = 'open';--> statement-breakpoint
UPDATE "maintenance_entries" e SET "rhythm_start" = p."from_week"
FROM "maintenance_week_periods" p
WHERE p."entry_id" = e."id";--> statement-breakpoint
DELETE FROM "maintenance_dates" d USING "maintenance_entries" e
WHERE e."id" = d."entry_id" AND e."interval_unit" = 'week' AND e."interval_count" = 1 AND d."state" = 'open';--> statement-breakpoint
UPDATE "maintenance_entries" SET "report_expected" = false, "announce_days" = NULL
WHERE "interval_unit" = 'week' AND "interval_count" = 1;
