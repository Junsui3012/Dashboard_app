ALTER TABLE "monitors" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "interval_seconds" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "timeout_ms" integer DEFAULT 10000 NOT NULL;--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "interval_seconds_range_check" CHECK ("monitors"."interval_seconds" BETWEEN 60 AND 86400);--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "timeout_ms_range_check" CHECK ("monitors"."timeout_ms" BETWEEN 1000 AND 60000);--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "timeout_lt_interval_check" CHECK ("monitors"."timeout_ms" <= ("monitors"."interval_seconds" * 500));