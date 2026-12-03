# This is the folder for storuing our custom middlewares.
The middlewares that are to be used in our application is defined here.

## request_logger.js
- Handles the logic for logging the http request cycle, status code, content size, timestamp, etc.
- Currently uses morgan to print the string to console.

## unknown_endpoint.js
- Handles the logic for what to show to the user when their entered url doesn't match any of the defined routes.
- Currently just sends a basic HTML.

## error_handler.js
- Handles the collective logic for any and all of our errors, a final falling point where any error can reach.
- Firstly checks if the headers are already sent before the error was thrown, i.e., the error occured after a response was sent to user, in that case, we cannot send a new error response and we forward the error to nothing.
- We store the original error (received by the route) in a separate variable and check in case it's not an error object, if it isn't, we convert it to an error object and put the thrown object as the 'cause'.
- We first create an initial error object of default state, i.e., 500 INTERNAL ERROR before checking in case it isn't classified in one of our defined errors, which means something is wrong on our end like a typo or referenceError or syntaxError.
- We finally log the details to the developers in a highly sophisticated and descriptive object.

## monitor_handlers.js
- Handles the repeating as well as primary logic for the /api/monitors route.
- `orgIdHandler` extracts the client's affiliated organization id. *currently uses the orgId stored in .env for developement purposes until auth and RBAC is implemented.
- `bodyUrlChecker` checks if the body contains a valid url for routes that require the url field. It checks if the url is provided as string, is within size, adds protocol if missing, rejects invalid protocols or hostnames with credentials. Uses tldts library to check if the TLD is valid or not, we don't know yet if the domain actually exists or not. Finally, we clean the pathname and put it back in the body. If any error is encountered anywhere, the catch block triggers an AppError. *currently doesn't allow users to add any ip based monitors, might create a separate dedicated function.