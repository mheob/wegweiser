CREATE TABLE "maintenance_reminders" (
	"entry_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "maintenance_reminders_entry_id_kind_key_pk" PRIMARY KEY("entry_id","kind","key"),
	CONSTRAINT "maintenance_reminders_kind_check" CHECK ("maintenance_reminders"."kind" in ('appointment', 'announce', 'overdue', 'report', 'weeks'))
);
--> statement-breakpoint
ALTER TABLE "maintenance_reminders" ADD CONSTRAINT "maintenance_reminders_entry_id_maintenance_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."maintenance_entries"("id") ON DELETE cascade ON UPDATE no action;