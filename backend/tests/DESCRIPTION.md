# This is the folder for our tests.
Here we define the various test and edge cases to automate validation and proper working.
- Sets the ENV_TYPE to 'test'.
- Uses the test concurrency = 1 flag.

## 1_health_check.test.js
- General health check routes to make sure the API works at all.
- Test `GET /` to get the home page.
- Test `GET /db_health` to test if database connection is working fine

## 2_monitor_api_check.test.js
- Tests the monitors route and operations, whether they are working properly as intended.
- *currently marked for re-structuring for bad suite design.
- Before any test, all the tables in the test database are cleared and then seeded with fresh values over and over.
- In the first suite, we try to make sure that the operations are able to add the correct values and the returned data matches that stored in the databases.
  * Before any of these tests, we make sure to clear all previous monitors and add a new monitor in the monitors table to start testing. We assign the returned database object to a variable scoped outside the beforeEach function.
  * Tests `GET /` that all monitors for that organization are returned.
  * Tests `GET /:id` if one particular monitor for the organization is returned and contains all relevant fields.
  * Tests `POST /` if an organization can successfully and correctly register a new monitor.
  * Tests `DELETE /:id` if an organization can safely delete a monitor.
  * Tests `PATCH /:id/new_url` if an organization can change the url of a monitor.
  * Tests 409 CONFLICT on `POST /` if the route throws when we try to add a new monitor with the same url in a single organization.
- In the second suite, we try to make sure that appropriate errors are thrown when trying to mess with monitors belonging to other organizations outside our own.
  * Before any of these tests, we make sure to clear the monitors table from previous tests and then we add monitors for 2 different organizations, both results stored in an outer variable.
  * Tests 404 NOT FOUND when trying to `GET /:id` another organization's monitor
  * Tests 404 NOT FOUND when trying to `DELETE /:id` another organization's monitor
  * Tests 404 NOT FOUND when trying to `PATCH /:id/new_url` another organizations's monitor