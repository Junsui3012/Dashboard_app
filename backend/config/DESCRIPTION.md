# This is the config folder.
Custom configuration for the application and business logic is defined here.

## env_vars.js
- Imports the .env file and exports them for the rest of the application so we don't have to import dotenv over and over.
- Exports the `PORT`, `HOST`, `ENV_TYPE` and `DATABASE_URL` variables for the project.

## worker_config.js
- Exports the `LOOP_INTERVAL_MS`, `MAX_INFLIGHTS` and `MAX_WORKERS` variables for the background workers.