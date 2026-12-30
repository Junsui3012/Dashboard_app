# This folder contains the utility functions and objects.
The helper functions and other objects that help us reuse same logic in multiple places.

## logger.js
- This file contains the functions for custom logging at various places in our code.
- `cout` is simple console output for the time being, useful for debugging and tracking. Can be replaced in future for storing in a file.
- `cerr` is simple console error output for the time being, useful for debugging and tracking.
- `errObj` gives us the object to be returned to the client when an error is encountered.
- `getErrorMessage` extracts the message from an error object.

## test_utils.js
- This file contains the functions and variables to be used in test files.
- `arbitrary_org_id` is an extra organization id so that we can test if our logic and routes behave as intended when interacting with some object that belongs to another organization.
- `assertTestDatabase` is a function that makes sure that we're currently connected to the test database before performing dangerous operations like truncate.
- `tables_test` is a variable that contains the list of all tables in the database.
- `clearTable_test` takes a table's name and deletes all records from it, no matter what organization.
- `clearMonitors_test` deletes all records from the monitors table.
- `deleteMonitor_test` deletes a monitor from the monitors table using the given id.
- `insertMonitors_test` takes 1 or more objects as parameters that are to be inserted as rows in the monitors table.
- `getMonitors_test` fetches the details of all the rows from the monitors table.
- `getMonitor_test` fetches the details of any 1 monitor using it's id from the monitors table.
- `truncateTable_test` takes a table's name and truncates it. config options have cascade which is true by default.
- `truncateTables_test` wipes all tables.
- `getChecks_test` fetches all checks.
- `getChecksFor_test` fetches all checks for a given monitor id.
- `alignChecksNow_test` updates monitors table and schedules the next check to now.
- `insertChecks_test` inserts rows of checks and gets all columns after inserting.
- `getOpenIncidents_test` fetches all open incidents where ended_at is null.
- `getClosedIncidents_test` fetches all open incidents where ended_at is not null.

## errors.js
- This file contains utility functions and methods for the errorHandler middleware. This was created so that we can normalize the different types of errors that might occur in our code, like explicitly thrown errors at runtime, database errors, express & http errors and our own logical or syntax errors. This creates a central point for handling all 
- `AppError` is a defined class that can be used by the developers of this application to throw errors within the code for intentional behavior.
- `createErrorMessageObject` creates the object with the required fields that is normalized and ready to be sent to the client. The messages in this object is not explanatory, meaning that the user only gets a vague idea about what's wrong without exposing the internal workings or structure of our application.
- `stripParams` removes anything after the params in database query errors so that user's sensitive doesn't get logged.
- `pg_error_mapping` maps postgres database error codes to respective messages to be sent to user.
- `isInternalError`, `isPgError`, `isHttpError` are all used to check whether the error belongs to that category of errors or not.
- `findErrorInChain` is used to find the deepest cause that first triggered an error in the cause chain of the error objects.
- `getChain` gets the trail that the series of errors caused, from the one that triggered the first error to the latest uppermost level.
- `classifyAsInternalError`, `classifyAsPgError`, `classifyAsHttpError` are all used to return the required error object to be sent to client if the error falls into that category.
- `classfiers` is the list of all the classifiers to be exported outside to the error handler.

## validators.js
- This file contains utility functions and methods for performing general validation checks throughout our codebase.
- `validateUrl` checks if the url is provided as string, is within size, adds protocol if missing, rejects invalid protocols or hostnames with credentials. Uses tldts library to check if the TLD is valid or not, we don't know yet if the domain actually exists or not. Finally, we clean the pathname and return it. If any error is encountered anywhere, the catch block triggers an AppError. *currently doesn't allow users to add any ip based monitors, might create a separate dedicated function. Also might consider removing aggressive normalization from URLs and including query params for API keys and maybe lock these features behind a paywall, lol.

## evaluators.js
- This file contains utility functions and methods for performing evaluation analysis and relevant operations.
- `getCheckLags` returns the monitorId, checkedAt time and the gap which is the time taken after the last check.

## duration.js
- This file stores the functions to normalize range and time inputs.
- `validSuffix` is an object that stores the valid suffixes, mapped to their factors for conversion to seconds. The allowed suffixes are `s` for seconds, `m` for minutes, `h` for hours, `d` for days, `w` for weeks, `mo` for months and `y` for years.
- `rangeToSeconds` is an object that takes a range string input and if valid, returns the equivalent seconds for that time period, if invalid, returns null.