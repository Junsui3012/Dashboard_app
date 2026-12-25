import { pgRole } from "drizzle-orm/pg-core";

export const dashboardUser = pgRole('monitoring_dashboard_user').existing()
