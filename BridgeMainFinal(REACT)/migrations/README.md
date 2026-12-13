# Database migrations

The SQL files are ordered and target MySQL 8.4 with InnoDB. Apply them to the
development database only after the database and Hyperdrive configuration have
been created and approved. No migration has been run against a remote database.

`0001_identity_and_listings.sql` creates the account/session tables and the
Carpool and Thrift tables from the fields used by the current app. Community
moderation tables live in `0002_community.sql`; posts are soft-removed and
moderation actions are retained in an audit table. That migration also seeds
the six initial Community categories. `0003_carpool_schedule_and_requests.sql`
adds departure dates, total seat capacity, and persistent rider requests.
`0004_campus_directories.sql` creates and seeds the read-only Rooms & PG and
Tech Fix directories used by the app.

Apply migrations in numeric order. Accepted ride requests reserve one seat;
cancelling an accepted request releases that seat. Drivers can accept or decline
pending requests. No migration has been run against a remote database.

To grant moderator access after creating the account, run a reviewed database
change for that account, for example:

```sql
UPDATE users SET role = 'admin' WHERE email = 'moderator@example.edu';
```

The app does not create a default administrator account.
