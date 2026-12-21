CREATE TABLE "survey_responses" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" integer,
	"participant_id" integer,
	"event_id" integer,
	"surveyed_on" date NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"name" text,
	"sc" text,
	"activity" text,
	"visit_count" text,
	"reasons" text[],
	"reason_other" text,
	"minutes" integer,
	"mobility_today" text,
	"mobility_usual" text,
	"age" integer,
	"age_note" text,
	"gender" text,
	"town" text,
	"chome" text,
	"living" text,
	"member_status" text,
	"club_raw" text,
	"club" text,
	"outing" text,
	"source_ref" text,
	"review_note" text,
	"issues" text[] DEFAULT '{}' NOT NULL,
	"filled" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "kind" text DEFAULT 'records' NOT NULL;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "responses" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;