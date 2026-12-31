CREATE TABLE "custom_field_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"field_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "custom_field_options_field_id_id_unique" UNIQUE("field_id","id")
);
--> statement-breakpoint
CREATE TABLE "custom_field_values" (
	"task_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"text" text,
	"number" numeric(18, 6),
	"cents" bigint,
	"date" date,
	"option_id" uuid,
	"user_id" uuid,
	"provider_id" uuid,
	CONSTRAINT "custom_field_values_task_id_field_id_pk" PRIMARY KEY("task_id","field_id"),
	CONSTRAINT "custom_field_values_value_check" CHECK (num_nonnulls("custom_field_values"."text", "custom_field_values"."number", "custom_field_values"."cents", "custom_field_values"."date", "custom_field_values"."option_id", "custom_field_values"."user_id", "custom_field_values"."provider_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "custom_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "custom_fields_type_check" CHECK ("custom_fields"."type" in ('text', 'number', 'amount', 'date', 'choice', 'person', 'provider'))
);
--> statement-breakpoint
ALTER TABLE "custom_field_options" ADD CONSTRAINT "custom_field_options_field_id_custom_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."custom_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_field_id_custom_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."custom_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_provider_id_service_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."service_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_option_fk" FOREIGN KEY ("field_id","option_id") REFERENCES "public"."custom_field_options"("field_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_fields" ADD CONSTRAINT "custom_fields_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "custom_field_values_field_id_option_id_idx" ON "custom_field_values" USING btree ("field_id","option_id");--> statement-breakpoint
CREATE INDEX "custom_field_values_provider_id_idx" ON "custom_field_values" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "custom_fields_project_id_idx" ON "custom_fields" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "task_events" DROP CONSTRAINT "task_events_kind_check";--> statement-breakpoint
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_kind_check" CHECK ("task_events"."kind" in ('created', 'responsible', 'due', 'section', 'completed', 'reopened', 'commentDeleted', 'attachmentAdded', 'attachmentRemoved', 'field', 'deleted'));