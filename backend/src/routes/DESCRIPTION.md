# This is the routes folder.
All the routes definitions live here.

## index.js
- This is the file for aggregating all the other specific routes.

## monitors.routes.js
- The CRUD operations on monitors table are defined here.
- *Currently assumes all incoming requests belong to the organization defined in the .env file. When auth is implemented, this will be changed to user's organization.
- Returns 403 FORBIDDEN if no organization ID is found, if found, stored in the locals of response object.
- `id` parameter is checked early for any route that needs it and itself handles rejection in case of error.
- Middleware for checking correct format of url in body is used with the routes that need the url (like post and patch). *likely will be adding the functionality to handle normalization of urls there as well (https://abc.com = https://abc.com/)
- `GET /` gets all monitors in that particular organization.
- `GET /:id` gets one specific monitor in the organization itself. If someone tries to get the id of a monitor in another organization, they get 404 NOT FOUND.
- `POST /` creates a new monitor for the organization of the sender.
- `DELETE /:id` attempts to delete a monitor for the organization itself. If no monitor is found with that id, 404 NOT FOUND is returned, otherwise the deleted object is returned. This is also safe in case someone from another organzisation has the id of monitor of another organization, they simply cannot delete another's monitor.
- `PATCH /:id/new_url` attempts to update only the url of the monitor. Of course, one cannot update any other organization's url. *one important edge case to consider for later: if let's say the current url is down and the incident is open in the incidents table, then we decide to update the url. If the new url is also currently down, the old incident isn't closed right now and it just continues from the old url to the new url as well, it doesn't close the already open incident when changing url yet. Should be replaced in a future build with a proper `PUT` route or make this more complete.