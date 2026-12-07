# This is the repos folder
Here, functions to communicate with the db are defined.

## checks.repo.js
- This file is used to store functions to perform operations on checks table in database.
- `insertChecks` accepts an array of rows, sorts them by monitor id for the index and inserts it into the database.
  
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
  * Finally, we return the updated row information\(id, url, timeoutMs, strictSuccess, dueAt) for our probe ticks.