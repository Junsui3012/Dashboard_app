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
  * Tests `POST /` if an organization can successfully and correctly register a new monitor.
  * Tests 409 CONFLICT on `POST /` if the route throws when we try to add a new monitor with the same url in a single organization.
- We have a suite for testing the `GET /:id` route operations.
  * Tests `GET /:id` if one particular monitor for the organization is returned and contains all relevant fields.
  * Tests 404 NOT FOUND when trying to `GET /:id` another organization's monitor.
- We have a suite for testing the `DELETE /:id` route operations.
  * Tests 404 NOT FOUND when trying to `DELETE /:id` another organization's monitor.
  * Tests `DELETE /:id` if an organization can safely delete a monitor.
- We have a suite for testing the `PATCH /:id/new_url` route operations.
  * Tests `PATCH /:id/new_url` if an organization can change the url of a monitor.
  * Tests 404 NOT FOUND when trying to `PATCH /:id/new_url` another organizations's monitor.
- We close the connection with after so our tests can move forward.
