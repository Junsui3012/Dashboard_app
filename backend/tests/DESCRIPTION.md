# This is the folder for our tests.
Here we define the various test and edge cases to automate validation and proper working.
- Sets the ENV_TYPE to 'test'.
- Uses the test concurrency = 1 flag.

## 1_health_check.test.js
- General health check routes to make sure the API works at all.
- Test `GET /` to get the home page.
- Test `GET /db_health` to test if database connection is working fine.
- We close the connection with after so our tests can move forward.

## 2_monitor_api_check.test.js
- Tests the monitors route and operations, whether they are working properly as intended.
- Before any test, all the tables in the test database are cleared and then seeded with fresh values over and over. Then, we add monitors for 2 different organizations, both results stored in an outer variable.
- We have a suite for testing the `GET /` route operations.
  * Tests `GET /` that all monitors for that organization are returned.
- We have a suite for testing the `POST /` route operations.
  * Tests `POST /` if an organization can successfully and register a new valid URL.
  * Tests `POST /` if an organization can successfully and register a new padded URL.
  * Tests 409 CONFLICT on `POST /` whether the route throws when we try to add a new monitor with the same url in a single organization.
  * Tests 400 BAD REQUEST on `POST /` whether the route throws when the URL is missing.
  * Tests 400 BAD REQUEST on `POST /` whether the route throws when the URL is invalid.
  * Tests 400 BAD REQUEST on `POST /` whether the route throws when the URL is embedded.
- We have a suite for testing the `GET /:id` route operations.
  * Tests `GET /:id` if one particular monitor for the organization is returned and contains all relevant fields.
  * Tests 404 NOT FOUND when trying to `GET /:id` another organization's monitor.
- We have a suite for testing the `DELETE /:id` route operations.
  * Tests 404 NOT FOUND when trying to `DELETE /:id` another organization's monitor.
  * Tests `DELETE /:id` if an organization can safely delete a monitor.
- We have a suite for testing the `PATCH /:id` route operations.
  * We have a sub-suite to classify url updates in one place.
    - Tests `PATCH /:id` if a request can change the url of a monitor.
    - Tests `PATCH /:id` if a request rejects an invalid url.
    - Tests `PATCH /:id` if a request rejects a SSRF url.
  * We have a sub-suite to classify interval and timeout updates in one place.
    - Tests `PATCH /:id` if a request can change the interval and timeout.
    - Tests `PATCH /:id` if a request can handle below minimum values for interval and timeout.
    - Tests `PATCH /:id` if a request can handle above maximum values for interval and timeout.
    - Tests `PATCH /:id` if a request can handle decimal values with .0 for interval and timeout.
    - Tests `PATCH /:id` if a request can handle string values for interval and timeout.
    - Tests `PATCH /:id` if a request can handle scientific string values for interval and timeout.
    - Tests `PATCH /:id` if a request can handle hex string values for interval and timeout.
    - Tests `PATCH /:id` if a request can accept timeout = \(interval / 2\) for interval and timeout.
    - Tests `PATCH /:id` if a request rejects arbitrary decimals for interval and timeout.
    - Tests `PATCH /:id` if a request rejects other input types for interval and timeout.
    - Tests `PATCH /:id` if a request rejects timeout > \(interval / 2\) interval and timeout.
  * We have a sub-suite to classify disabled and strict success updates in one place.
    - Tests `PATCH /:id` if a request can change disabled and strict success.
    - Tests `PATCH /:id` if a request can handle string values for disabled and strict success.
    - Tests `PATCH /:id` if a request rejects arbitrary string values for disabled and strict success.
    - Tests `PATCH /:id` if a request rejects other input types for disabled and strict success.
  * Tests 404 NOT FOUND when trying to `PATCH /:id` another organizations's monitor.
- We close the connection with after so our tests can move forward.

## 3_probe_function.test.js
- Tests the probe function in the checker/ folder and ensures it returns the correct result type based on the situation
- Before any test, we first initialize a global http server so we can simulate different situations accordingly. We only have to change the handler function which automatically updates how the server behaves without having to restart the server everytime and assigning a new port.
- Note that we have written the start of server in a promise and waited for it to resolve. This is required because server.listen(port, cb) immediately returns synchronously after executing and moves on to the next line of code but the server may not be listening yet because the function only initialized the socket mounting, we want our tests to begin only once the server actually starts listening. The same is true for server.close(cb).
- We put the test server on port 0, i.e., any random available port.
- We have a suite for testing input validation.
  * Tests whether the probe function accepts valid URLs.
  * Tests whether the probe function accepts URLs with leading and trailing whitespaces.
  * Tests whether the probe function throws `AppError` on non URL strings when strict mode is on or off.
  * Tests whether the probe function throws `AppError` on URL embedded in a string when strict mode is on or off.
  * Tests whether the probe function throws `AppError` on a URL with different protocol when strict mode is on or off.
- We have a suite for leniently testing HTTP response on an active server.
  * Tests whether probe returns 'ok' for 2XX responses with 'http_error' errorType.
  * Tests whether probe returns 'ok' for 4XX responses with 'http_error' errorType.
  * Tests whether probe returns 'bad' for 5XX responses with 'http_error' errorType.
- We have a suite for strictly testing HTTP response on an active server.
  * Tests whether probe returns 'ok' for 2XX responses with 'http_error' errorType.
  * Tests whether probe returns 'bad' for 4XX responses with 'http_error' errorType.
  * Tests whether probe returns 'bad' for 5XX responses with 'http_error' errorType.
- We have a suite for testing connection refusal on an inactive server.
  * Before any tests in this suite, creates and closes another arbitrary server.
  * Tests whether probe returns 'bad' when requesting the closed server with 'connection_refused' errorType.
- We have a suite for testing timeout on an unresponsive server.
  * Before any tests in this suite, makes handler a function which never returns a response.
  * Tests whether probe returns 'bad' after 10s (default) of requesting with 'timeout' errorType.
  * Tests whether probe returns 'bad' after 1s (minimum) of requesting with 'timeout' errorType.
  * Tests whether probe returns 'bad' after 60s (maximum) of requesting with 'timeout' errorType.
- We have a suite for testing dns failure on some unresolvable host.
  * Tests whether probe returns 'bad' on the unresolvable host (.invalid) with 'dns_failure' errorType.
- We have a suite for testing miscellaneous server behaviour.
  * Tests whether probe returns 'bad' when connection socket gets destroyed mid request with 'other' errorType.
  * Tests whether probe returns 'bad' when response header is too large with 'other' errorType.
- We close the global http server so our tests can move forward.

## 4_worker.test.js
- Tests the worker functions, namely the runner's ticks and drain as well as the main loop behaviour.
- Before we begin any tests, we initialize our `toJSON` for logging, `probeRes` for skipping URL fetching and simply returning a sample result object and `createLock` in order to make stopping points in the loops for the async behavior.
- We also create a before function to wipe the entire database once and then insert two sample monitors to test, we do this only once and for every subsequent test, we simply set the `next_check_at` time back to now instead of deleting and inserting over and over.
- We create a `times` object in order to get times statically when checking starting or ending times of incidents and making sure they align. `createCheck` is a function especially created for inserting checks for the incidents testing.
- We have a suite for testing every monitor's tick process.
  * First initialize a runner object with a mock probe function.
  * Tests whether a flush produces no more than 1 row per monitor.
  * Tests whether a tick skips monitors that are already claimed.
- We have a suite for testing individual monitor behaviour in special situations.
  * Tests whether a runner never claims monitors above it's limit of concurrent in-flight requests by locking the mock probe and running two ticks simultaneously and making sure nothing is claimed or requested on the second tick.
  * Tests whether fast completed checks are written in the database without waiting for all claimed monitors to finish.
  * Tests whether failed inserts into the database are caught.
- We have a suite for testing the main loop behaviour.
  * Firstly inserts the removed monitors from last test.
  * Tests whether the loop flushes in-flight requests after aborting even while some requests are still in-flight. Uses a number of retires to mock a running and waiting loop until it actually picks up a monitor to test.
  * Tests whether a loop is able to persist even if a tick crashes mid execution and if it increases the time of waiting after each failure.

## 5_incidents.test.js
- Tests the incident behaviour and whether it can handle and fix drifting cases.
- *Important: need to implement test for change of url during an incident. behaviour not decided yet, that's no test for now. when done, change this line in the monitors route DESCRIPTION.md as well.
- before we begin any tests, we create a before function to wipe the entire database once and then insert two sample monitors to test, we do this only once and for every subsequent test, we simply set the `next_check_at` time back to now instead of deleting and inserting over and over.
- We also create a `times` object in order to get times statically when checking starting or ending times of incidents and making sure they align. `createCheck` is a function especially created for inserting checks for the incidents testing.
- We have a suite for testing the Incident behaviour.
  * First we define an arbitrary probe function which we will manipulate the nature of the check result.
  * We insert a single monitor into the table to check individual behaviour.
  * After each test, we want to wipe out our checks and incidents table. Note that we didn't truncate incidents because monitors table has a foreign key on it, if we truncate it, monitors table will be cascaded as well, that's why we delete.
  * `sequences` is a map which stores the sequence and the corresponding expected result `op` for number of open incidents and `cl` for number of closed incidents.
  * `runSequence` is a function which executes and calls the runner object and stores the times in the provided arrays in-place. It accepts the sequence as an object of the url mapped to it's respective sequence so that when we redefine the probe function, we can pass in the check type \('ok' or 'bad'\) asymmetrically when using different monitors.
  * We iterate through the tests for each value in the `sequences` map for different variations of sequences and other edge cases for the expected results.
- We have a sub-suite for testing for the behaviour of two independent monitors and how they handle incident start and closing asymmetrically.
  * We insert two monitors first into the monitors table.
  * We create a new `sequences` map for two monitors where the sequences are messy and asymmetrical.
  * We iterate through the tests for each value in the `sequences` map for different variations of sequences and other edge cases for the expected results.