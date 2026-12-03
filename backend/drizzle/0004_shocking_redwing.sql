ALTER TABLE "monitors" DROP CONSTRAINT "interval_seconds_range_check";--> statement-breakpoint
ALTER TABLE "monitors" DROP CONSTRAINT "timeout_ms_range_check";--> statement-breakpoint
ALTER TABLE "monitors" DROP CONSTRAINT "timeout_lt_interval_check";--> statement-breakpoint
DROP INDEX "one_open_incident_per_monitor";--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "next_check_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "incidents_one_open_incident_per_monitor" ON "incidents" USING btree ("monitor_id") WHERE "incidents"."ended_at" IS NULL;--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_url_format_check" CHECK ("monitors"."url" ~* '^https?://[^\s/?#@]+([/?#]\S*)?$' AND char_length("monitors"."url") <= 2048);--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_interval_seconds_range_check" CHECK ("monitors"."interval_seconds" BETWEEN 60 AND 86400);--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_timeout_ms_range_check" CHECK ("monitors"."timeout_ms" BETWEEN 1000 AND 60000);--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_timeout_lt_interval_check" CHECK ("monitors"."timeout_ms" <= ("monitors"."interval_seconds" * 500));