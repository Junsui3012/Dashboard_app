# This is the database folder. 
All database related definitions and configurations live here.

## db.js
- Contains definition of pool and drizzle object.
- Initializes the object for the pool of connections, additional configurations can be found and modified here.
- Initializes the drizzle object uesd for querying.
- Creates two connections, one for normal operations and another exclusively for background workers(since worker string needs specific role permissions, we have a separate connection string for it).

## enums.js
- Contains the literal values for any field in the table schema.
- All possible error types have been defined here.
- All possible check statuses have been defined here.
- Any modification require a migration.

## schema.js
- This is where the actual table definitions live.
- Roles and permissions tables.
  * Roles of users.
  * Permissions granted by roles.
  * Mapping of roles to the permissions it grants.
    - Uses a composite primary key making each role -&gt; permission mapping unique, role first because we're unlikely to explore which roles does a permission belongs to. Even if we do, the values are too few to matter realistically.
    - Role version can be used to detect whether any changes were made to the user's roles, if yes, access tokens can be revoked in redis using this value. It could also be done with updated_at.
- Users and organizations tables.
  * Table for details of a user account.
    - Uses a check to reject any emails that are not lowercase or have trailing spaces as a guardrail, the conversion will be done at application level.
  * Table for details of an organization.
  * Memebership table for mapping users to their organization.
    - Uses a composite primary key making each organization -&gt; user mapping unique, organization first because we're likely to query an organization's users very often. This ensures that an organization's users are stored in a series.
    - Put an index on users specifically because we would also like to make the lookup for which organizations does a user belong to very fast.
- Monitors, checks and incident tables.
  * Table for storing the details of the monitors defined by an organization.
    - Unique index on org id -&gt; url to ensure that an organization doesn't put in duplicate urls.
    - Checks for interval to be between 60 seconds and 24 hours.
    - Checks for timeout to be between 1 second and 60 seconds.
    - Checks for timeout to be at least less than half of interval period. This ensures there are no race conditions.
    - Partial index for next_check_at where disabled is false so active monitors can be fetched quickly.
    - Disabled flag to pause a monitor without deleting it.
    - StrictSuccess flag to decide whether we strictly want 200-299 response status or anything &lt;500 works.
    - Row level security policy for making sure the current user actually belongs to the organization by checking from the membership table.
  * Table for storing the details of checks made by each monitor every 60 seconds.
    - No unique id field.
    - Composite primary key on monitor id -&gt; checked at timestamp, ensuring that we can query by monitor id first and then get a range of checks within a particular time period. 
    - Row level security policy for making sure the current user actually belongs to the organization by using the policy on monitors table.
    - *Will add a partition to this in later implementations.
  * Table for storing incidents.
    - Has a partial unique partial index on monitor id where ended at is NULL, i.e., the id already has an open incident so it cannot start another incident until the last one is fixed.
    - Row level security policy for making sure the current user actually belongs to the organization by using the policy on monitors table.
- Refresh tokens and sessions tables.
  * Table for storing the details of the refresh tokens so they can be tracked, revoked, managed and modified.
    - Made token hash the primary key since it's technically supposed to be unique, is the main metric for token lookup like in logout. Each value is stored as the SHA256 hash of the original token.
    - Added an index on user id to remove all tokens associated with this user.
    - Added an index on expires at so all expired tokens can be removed in a single fast wash.

## seed.js
- This is used to put dummy data in the database.
- Exports an async function that puts in dummy data for:
  * organizations
  * roles
  * permissions
- Exports an async function that puts in dummy data for monitors.

## roles.js
- This is where we store the different roles in our database.
- `monitoring_dashboard_user` is the role for interacting with the database whose permissions are managed outside the application.

## guc.js
- This is where the expressions for Grand Unified Configuration are kept.
- `currentUserId` is the sql statement for retreiving the id set in the `app.user_id` namespace or return `NULL` if not found.
- `setUserId` is a function which is a shorthand for setting the user id in the application itself inside transactions.
- `withUserId` is a function which is a self contained transaction for setting user id and simultaneously executing a query in a function. The defined function MUST contain a `tx` parameter.