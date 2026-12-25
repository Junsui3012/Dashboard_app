GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO monitoring_dashboard_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO monitoring_dashboard_user;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO monitoring_dashboard_user;

GRANT SELECT, INSERT, UPDATE, DELETE, MAINTAIN ON TABLE checks, incidents TO monitoring_dashboard_worker;
GRANT SELECT, UPDATE ON TABLE monitors TO monitoring_dashboard_worker;
ALTER ROLE monitoring_dashboard_worker BYPASSRLS;
