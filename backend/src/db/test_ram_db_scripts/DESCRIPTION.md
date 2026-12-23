# This is the folder for sql scripts for initializing db scripts.
Here, we have defined sql files for initializing the database and it's roles and states so that we can run a docker postgres server for running our test scripts and prevent repeated disk writes.

## initialize_ram_database.sql
- Here, the SQL for creation of database and roles are defined.

## initialize_ram_roles.sql
- Here, the SQL for granting the relevant permissions to the roles.