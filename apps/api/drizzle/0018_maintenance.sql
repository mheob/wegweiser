CREATE TABLE "maintenance_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"state" text NOT NULL,
	"due" date NOT NULL,
	"original_due" date NOT NULL,
	"appointment_date" date,
	"appointment_time" time,
	"outage_from_date" date,
	"outage_from_time" time,
	"outage_until_date" date,
	"outage_until_time" time,
	"outage_text" text,
	"announced_on" date,
	"done_on" date,
	"result" text,
	"note" text,
	"participants" text,
	"report_seen_at" timestamp with time zone,
	"report_seen_by" uuid,
	"drop_reason" text,
	"created_by_date_id" uuid,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	CONSTRAINT "maintenance_dates_state_check" CHECK ("maintenance_dates"."state" in ('open', 'done', 'dropped', 'not_done')),
	CONSTRAINT "maintenance_dates_result_check" CHECK ("maintenance_dates"."result" in ('no_findings', 'defect')),
	CONSTRAINT "maintenance_dates_closed_check" CHECK (("maintenance_dates"."state" = 'open') = ("maintenance_dates"."closed_at" is null)),
	CONSTRAINT "maintenance_dates_done_check" CHECK (num_nonnulls("maintenance_dates"."done_on", "maintenance_dates"."result") = case when "maintenance_dates"."state" = 'done' then 2 else 0 end),
	CONSTRAINT "maintenance_dates_dropped_check" CHECK (("maintenance_dates"."state" = 'dropped') = ("maintenance_dates"."drop_reason" is not null)),
	CONSTRAINT "maintenance_dates_appointment_check" CHECK ("maintenance_dates"."appointment_time" is null or "maintenance_dates"."appointment_date" is not null),
	CONSTRAINT "maintenance_dates_outage_check" CHECK (case when "maintenance_dates"."outage_from_date" is null
				then num_nonnulls("maintenance_dates"."outage_from_time", "maintenance_dates"."outage_until_date", "maintenance_dates"."outage_until_time", "maintenance_dates"."outage_text") = 0
				else "maintenance_dates"."outage_text" is not null and ("maintenance_dates"."outage_until_time" is null or "maintenance_dates"."outage_until_date" is not null) end)
);
--> statement-breakpoint
CREATE TABLE "maintenance_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"place" text NOT NULL,
	"kind" text NOT NULL,
	"performer" text NOT NULL,
	"provider_id" uuid,
	"interval_unit" text NOT NULL,
	"interval_count" integer,
	"rhythm_start" date NOT NULL,
	"report_expected" boolean NOT NULL,
	"announce_days" integer,
	"note_doc" jsonb,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "maintenance_entries_kind_check" CHECK ("maintenance_entries"."kind" in ('maintenance', 'inspection', 'own_check')),
	CONSTRAINT "maintenance_entries_performer_check" CHECK ("maintenance_entries"."performer" in ('provider', 'property_management', 'house_staff', 'lift_attendants', 'board')),
	CONSTRAINT "maintenance_entries_provider_check" CHECK (("maintenance_entries"."performer" = 'provider') = ("maintenance_entries"."provider_id" is not null)),
	CONSTRAINT "maintenance_entries_interval_unit_check" CHECK ("maintenance_entries"."interval_unit" in ('once', 'week', 'month', 'year')),
	CONSTRAINT "maintenance_entries_interval_count_check" CHECK (("maintenance_entries"."interval_unit" = 'once') = ("maintenance_entries"."interval_count" is null) and ("maintenance_entries"."interval_count" is null or "maintenance_entries"."interval_count" > 0))
);
--> statement-breakpoint
CREATE TABLE "maintenance_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "maintenance_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"entry_id" uuid NOT NULL,
	"date_id" uuid,
	"actor_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "maintenance_events_kind_check" CHECK ("maintenance_events"."kind" in ('created', 'updated', 'ended', 'resumed', 'due', 'appointment', 'outage', 'announced', 'done', 'dropped', 'record', 'report', 'reopened', 'past'))
);
--> statement-breakpoint
CREATE TABLE "maintenance_responsible" (
	"entry_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "maintenance_responsible_entry_id_user_id_pk" PRIMARY KEY("entry_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "maintenance_dates" ADD CONSTRAINT "maintenance_dates_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_dates" ADD CONSTRAINT "maintenance_dates_report_seen_by_users_id_fk" FOREIGN KEY ("report_seen_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_dates" ADD CONSTRAINT "maintenance_dates_created_by_date_id_maintenance_dates_id_fk" FOREIGN KEY ("created_by_date_id") REFERENCES "public"."maintenance_dates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_dates" ADD CONSTRAINT "maintenance_dates_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_entries" ADD CONSTRAINT "maintenance_entries_provider_id_service_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."service_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_entries" ADD CONSTRAINT "maintenance_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD CONSTRAINT "maintenance_events_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD CONSTRAINT "maintenance_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_responsible" ADD CONSTRAINT "maintenance_responsible_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_responsible" ADD CONSTRAINT "maintenance_responsible_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "maintenance_dates_entry_id_idx" ON "maintenance_dates" USING btree ("entry_id","due");--> statement-breakpoint
CREATE UNIQUE INDEX "maintenance_dates_open_idx" ON "maintenance_dates" USING btree ("entry_id") WHERE "maintenance_dates"."state" = 'open';--> statement-breakpoint
CREATE INDEX "maintenance_entries_provider_id_idx" ON "maintenance_entries" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "maintenance_events_entry_id_idx" ON "maintenance_events" USING btree ("entry_id","id");