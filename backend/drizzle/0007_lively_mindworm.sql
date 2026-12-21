ALTER TABLE "checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "incidents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "monitors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "checks_org_isolation" ON "checks" AS PERMISSIVE FOR ALL TO "monitoring_dashboard_user" USING (monitor_id IN (SELECT id FROM monitors)) WITH CHECK (monitor_id IN (SELECT id FROM monitors));--> statement-breakpoint
CREATE POLICY "incidents_org_isolation" ON "incidents" AS PERMISSIVE FOR ALL TO "monitoring_dashboard_user" USING (monitor_id IN (SELECT id FROM monitors)) WITH CHECK (monitor_id IN (SELECT id FROM monitors));--> statement-breakpoint
CREATE POLICY "monitors_org_isolation" ON "monitors" AS PERMISSIVE FOR ALL TO "monitoring_dashboard_user" USING (organization_id IN (
                    SELECT organization_id FROM membership
                    WHERE user_id = nullif(current_setting('app.user_id', true), '')::uuid
                )) WITH CHECK (organization_id IN (
                    SELECT organization_id FROM membership
                    WHERE user_id = nullif(current_setting('app.user_id', true), '')::uuid
                ));