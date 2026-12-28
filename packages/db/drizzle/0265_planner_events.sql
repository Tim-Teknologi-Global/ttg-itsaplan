CREATE TABLE "planner_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"user_id" text,
	"type" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"minutes_per_day" integer,
	CONSTRAINT "planner_event_assignee_check" CHECK ("planner_event"."user_id" is not null or "planner_event"."type" = 'holiday'),
	CONSTRAINT "planner_event_dates_check" CHECK ("planner_event"."start_date" <= "planner_event"."end_date"),
	CONSTRAINT "planner_event_minutes_check" CHECK ("planner_event"."minutes_per_day" between 1 and 1440)
);
--> statement-breakpoint
ALTER TABLE "planner_event" ADD CONSTRAINT "planner_event_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planner_event" ADD CONSTRAINT "planner_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planner_event_workspace_dates_idx" ON "planner_event" USING btree ("workspace_id","start_date","end_date");--> statement-breakpoint
CREATE INDEX "planner_event_user_idx" ON "planner_event" USING btree ("user_id");