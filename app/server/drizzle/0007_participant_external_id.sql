ALTER TABLE "participants" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_external_id_unique" UNIQUE("external_id");