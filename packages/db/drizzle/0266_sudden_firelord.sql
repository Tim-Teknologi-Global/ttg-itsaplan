CREATE TABLE "timesheet_filter_template" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"filters" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planner_event" DROP CONSTRAINT "planner_event_assignee_check";--> statement-breakpoint
ALTER TABLE "planner_event" ADD COLUMN "team_id" integer;--> statement-breakpoint
ALTER TABLE "planner_event" ADD COLUMN "created_by" text;--> statement-breakpoint
ALTER TABLE "planner_event" ADD COLUMN "recurrence" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "timesheet_filter_template" ADD CONSTRAINT "timesheet_filter_template_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timesheet_filter_template" ADD CONSTRAINT "timesheet_filter_template_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "timesheet_filter_template_owner_idx" ON "timesheet_filter_template" USING btree ("workspace_id","user_id");--> statement-breakpoint
ALTER TABLE "planner_event" ADD CONSTRAINT "planner_event_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planner_event" ADD CONSTRAINT "planner_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planner_event" ADD CONSTRAINT "planner_event_assignee_check" CHECK ("planner_event"."user_id" is not null or "planner_event"."type" = 'holiday' or ("planner_event"."type" = 'booking' and "planner_event"."team_id" is not null));