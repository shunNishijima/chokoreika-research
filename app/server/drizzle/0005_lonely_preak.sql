CREATE TABLE "club_activities" (
	"id" serial PRIMARY KEY NOT NULL,
	"club" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "club_activities_club_name" ON "club_activities" USING btree ("club","name");