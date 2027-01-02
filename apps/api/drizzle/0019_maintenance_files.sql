CREATE TABLE "maintenance_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date_id" uuid NOT NULL,
	"uploader_id" uuid NOT NULL,
	"name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "maintenance_files_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "maintenance_events" DROP CONSTRAINT "maintenance_events_kind_check";--> statement-breakpoint
ALTER TABLE "maintenance_files" ADD CONSTRAINT "maintenance_files_date_id_maintenance_dates_id_fk" FOREIGN KEY ("date_id") REFERENCES "public"."maintenance_dates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_files" ADD CONSTRAINT "maintenance_files_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "maintenance_files_date_id_idx" ON "maintenance_files" USING btree ("date_id","created_at");--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD CONSTRAINT "maintenance_events_kind_check" CHECK ("maintenance_events"."kind" in ('created', 'updated', 'ended', 'resumed', 'due', 'appointment', 'outage', 'announced', 'done', 'dropped', 'record', 'report', 'reopened', 'past', 'file_added', 'file_removed'));