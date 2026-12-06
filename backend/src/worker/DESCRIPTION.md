# This is the worker folder
Here, the background processes for checks are defined.

## tick.js
- This file contains the logic for actions in a singular tick.
- The process goes:
  1. Start performance timer.
  2. Claim monitors.
  3. a. Start Probes.<br>
     b. Store insert promise.
  4. Wait for all promises to be resolved or rejected.
  5. Insert all fulfilled rows in the database.
  6. Stop performance timer.
  7. Return the summary of the tick on success.
  8. On error, log it and return null.

## main.js
- This file contains the logic for running the main loop which repeatedly runs ticks at fixed intervals.
- Tracks the time the function was started, this will be used as a reference for starting future ticks. We also track the number of consecutive failures.
- First, we try to run the tick, if successful, log the results and reset the consecutive failures to 0
- If we catch an error, we increase the count of failures.
- Now we try to calculate the remaining time period. We add a fixed amount of time to the nextLoop reference so that our ticks always start at roughly the same intervals. We compute the remaining time by subtracting the current time from the target time, i.e., the new nextLoop. We will delay for this duration. However, in case that this delay is negative, i.e., a tick cycle overshot the interval period, we will not bother trying to make up for the lost time and simply move the nextLoop reference to the new starting point for every subsequent cycle.
- Now, we also implement a fallback, if there are too many consecutive failures, we would probably want to reduce the load on our application, hence we use the consecutive failure count to increase the delay by the orders of 2 but with a maximum fallback so that it doesn't scale infinitely.
- We finally use the promise version of setTimeout to delay until the next tick which can also be aborted.

## index.js
- This file contains the main executable logic for running multiple workers and handling graceful shutdown and restart when a worker fails.
- `controllers` array creates `workers` number of `AbortController` objects for each worker\(main loop\).
- `workerShutdown` simply waits for the `'SIGINT'` or `'SIGTERM'` signal to arrive and aborts each controller one by one such that no ongoing worker that is writing to the database or pinging is killed in between and only shutdown when all processes are complete.
- `runWorker` is a function that simply assigns an id to each running worker based on the index of the created array. We log each crashed worker separately instead of waiting for all other workers to crash before logging.
- The lower most `await Promise.allSettled(...)` block starts the workers and passes the abort controllers from the `controllers` array along with the index as id.