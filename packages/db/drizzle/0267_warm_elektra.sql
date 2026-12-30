CREATE TABLE "project_report_multiplier" (
	"project_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"multiplier" numeric(8, 2) NOT NULL,
	CONSTRAINT "project_report_multiplier_project_id_user_id_pk" PRIMARY KEY("project_id","user_id"),
	CONSTRAINT "project_report_multiplier_positive" CHECK ("project_report_multiplier"."multiplier" >= 0)
);
--> statement-breakpoint
ALTER TABLE "project_report_multiplier" ADD CONSTRAINT "project_report_multiplier_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_report_multiplier" ADD CONSTRAINT "project_report_multiplier_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;