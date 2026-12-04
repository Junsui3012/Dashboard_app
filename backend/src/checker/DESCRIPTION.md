# This is the checker folder
Here, we define functions for outbound health checks against monitored targets and return a normalized result.

## probe.js
- Contains definition of probe function which sends a request to a URL with a timeout and returns an appropriate result.
- In case of invalid url input, throws an AppError. Otherwise, handles other errors and returns the normalized object.
- Checks strictly for 200-299 when strictSuccess is enabled, otherwise checks if server returns any response that is not 5xx.
- *Redirects are followed for the current build which is a SSRF security flaw. To be fixed in later build.
- When multiple underlying errors exist, the most actionable one is prioritized: http_error &gt; connection_refused &gt; timeout &gt; dns_failure &gt; other
- Returned object structure:
  * `status`: 'ok' or 'bad' depending on the response.
  * `startedAt`: the actual timestamp with tz which tells when probe was started.
  * `latency`: elapsed time in ms.
  * `httpStatus`/`httpStatusMessage`: when a response was received.
  * `errorType`: classifies the error based on our categories in enums.
  * `errorCode`, `errorMessage`, `detail`: error specifics for network failures