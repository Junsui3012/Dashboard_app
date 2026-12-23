# This is the config folder.
Custom configuration for the application and business logic is defined here.

## env_vars.js
- Imports the .env file and exports them for the rest of the application so we don't have to import dotenv over and over.
- Exports the `PORT`, `HOST`, `ENV_TYPE`, `DATABASE_URL` and `WORKER_DATABASE_URL` variables for the project.

## worker_config.js
- Exports the `LOOP_INTERVAL_MS`, `MAX_INFLIGHTS` and `MAX_WORKERS` variables for the background workers.
- Also exports the `MIN_BAD_CHECKS_TO_OPEN_INCIDENT` and `MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT` to control how many consecutive good or bad checks to wait for before closing or opening incidents respectively.