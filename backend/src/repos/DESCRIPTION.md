# This is the repos folder
Here, functions to communicate with the db are defined.

## checks.repo.js
- This file is used to store functions to perform operations on checks table in database.
- `insertChecks` accepts an array of rows, sorts them by monitor id for the index and inserts it into the database.
- `shouldOpenIncident` is a helper function that checks whether the 3 latest checks are bad or not, and should an incident be opened or not.

## monitors.repo.js
- This file is used to store functions to perform operations on monitors table in database.
- `claimDueMonitors` is a function that retreives the batch count to get the number of monitors to retrieve. We use a custom query that cleverly locks the rows that are currently being used. It performs all of these operations in a single query, without using a transaction. The following is a complete breakdown of the custom query:
  * Start a CTE with `WITH ... AS`. `MATERIALIZED` allows us to store the results of the query, to make sure it doesn't get optimized while executing the update query, which might mess with the row locks, without it, postgres might inline the query into the join, and then some operations can behave unpredictably. By using it, we ensure the query first completes before running the update statement.
  * From the CTE, we get the monitor ids to update as well as their initial next_check_at aliased as due_at so that we can calculate the lag between the scheduled time vs the actual probe time.
  * Selects the rows where `next_check_at <= now() AND disabled = false`, order them in ascending order and limit to batch size.
  * `FOR UPDATE SKIP LOCKED` is the most important statement in the entire query. `FOR UPDATE` locks the rows internally so that they cannot be modified or read by other processes until the transaction ends \(commit or rollback\). `SKIP LOCKED` tells postgres how to behave when another row tries to get these locked rows, in this case, it tells them to skip over them like they don't exist instead of waiting for it to be free or getting an error.
  * `UPDATE` starts the process of updating the monitors for the retrieved ids. `SET` changes the next check's time to the current time + interval stored in `interval_sec` &plusmn; a jitter which is at most 5% of `interval_sec` to:
    1. Prevent thundering herd when many monitors see the same url set at the same time.
    2. Keep the average check time consistent with &plusmn;.
  * Finally, we return the updated row information\(id, url, timeoutMs, strictSuccess, dueAt, openIncidentId) for our probe ticks.
- `getMonitors` is a function that takes the organization id as a parameter and returns all the monitors in that organization.
- `getMonitor` is a function that takes the organization id and the monitor id as parameters and returns the monitor retreived.
- `insertMonitor` is a function that takes the required parameters such as `orgId`, `url`, `disabled`, `intervalSec`, `timeoutMs`, `createdAt` and `strictSuccess` values from the user.
- `deleteMonitor` is a function that takes the organization id and monitor id to delete the monitor from the database.
- `patchMonitor` is a function that takes the organization id and monitor id along with the setting parameters like url, interval seconds, timeout ms, disabled and strict success to update the monitor configuration.

## incidents.repo.js
- This file is used to provide functions for interacting with the incidents database.
- **depricated:** `startIncident` is the function used to check whether the latest `MIN_BAD_CHECKS_TO_OPEN_INCIDENT` checks are bad, and open an incident if one is not open already in one large atomic cte.
- **depricated:** `endIncident` is the function used to check whether the latest `MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT` checks are good, and only update if there is currently an incident open.
- `startIncidents` is the function used to check whether the latest `MIN_BAD_CHECKS_TO_OPEN_INCIDENT` checks are bad, and open an incident if one is not open already in one massive atomic cte for a batch of multiple inserted check rows.
- `endIncidents` is the function used to simply update the incidents table to close the open incident and then remove the pointer in monitors table to the incident in a single cte.
- `endIncidentsVerified` is the function used to check whether the latest `MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT` checks are good, and only update if there is currently an incident open for a batch of multiple inserted check rows.
- `getOpenIncide+nts` is the function used to fetch all the currently open incidents in the incidents table.
- `getOpenIncidentsFro` is the function used to fetch all the currently open incidents for the provided list of monitors in the incidents table and change the openIncidentId to the correct value.

## stats.repo.js
- This file is used for storing functions that provide the statistical summary of checks and incidents.
- `getScopedChecksCte` returns a cte for a `monitorId` that gets the checks between the lower and upper limits of time.
- `getMonitorMetadataCte` returns the monitor with the `orgId` and `monitorId` in order to verify that the monitor actually exists within this organization and if it exists, retreive it's metadata.
- `getStats` is the main stats function which provides a full summary of all checks within the range combined. It takes monitor id as `monitorId`, organization id as `orgId`, size of window in seconds as `periodSeconds` and the anchor before which we're measuring with respect to current date in seconds as `before`. It returns the data as `monitor` information, `p50`, `p95`, `p99`, `totalCount`, `okCount`, `badCount`, `uptime`, `lastCheck` details, `lastIncident` details and `hasOpenIncident` for whether an incident is currently open or not.
- `getSeries` is the main function which divides a given period into buckets of equal intervals and gets stats over those buckets. Currently, it rejects any input where the period is not fully divisible by the given bucket size. It takes monitor id as `monitorId`, organization id as `orgId`, size of window in seconds as `periodSeconds`, the anchor before which we're measuring with respect to current date in seconds as `before` and the size of each bucket in seconds as `bucketSizeSeconds`. It returns the result as an object with a `monitor` metadata field and a `series` field which is a list of all summaries with each `bucketStart` for each record withing the given period.
- `getIncidentStats` is the main function which gets the incident information within the specified time period. It takes monitor id as `monitorId`, organization id as `orgId`, size of window in seconds as `periodSeconds` and the anchor before which we're measuring with respect to current date in seconds as `before`. It returns the result as an object with a `monitor` metadata field and an `incidents` field which is a list of all incidents within the given period.