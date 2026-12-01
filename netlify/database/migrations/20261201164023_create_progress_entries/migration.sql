CREATE TABLE "progress_entries" (
	"learner" text,
	"kind" text,
	"item" text,
	"day" text NOT NULL,
	"minutes" integer DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "progress_entries_pkey" PRIMARY KEY("learner","kind","item")
);
--> statement-breakpoint
CREATE INDEX "progress_learner_day_idx" ON "progress_entries" ("learner","day");