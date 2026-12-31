CREATE TABLE "team_weekly_report_forecast" (
	"team_id" integer NOT NULL,
	"week_start" date NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"forecast" jsonb NOT NULL,
	CONSTRAINT "team_weekly_report_forecast_team_id_week_start_pk" PRIMARY KEY("team_id","week_start")
);
--> statement-breakpoint
CREATE TABLE "team_weekly_report_setting" (
	"team_id" integer PRIMARY KEY NOT NULL,
	"settings" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_weekly_report_forecast" ADD CONSTRAINT "team_weekly_report_forecast_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_weekly_report_setting" ADD CONSTRAINT "team_weekly_report_setting_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;