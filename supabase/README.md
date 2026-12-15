# Supabase

See the [root development guide](../README.md#local-backend-development) for prerequisites, startup, service URLs, and Angular connectivity checks.

[`config.jsonc`](config.jsonc) defines the local `vowed` stack, including service ports and the database major version. Keep shared backend configuration, migrations, functions, and seed data under version control. Keep local CLI state such as `.temp/` and secret files such as `functions/.env` out of commits.

For CLI commands, run `npx supabase --help` or see the [Supabase local development guide](https://supabase.com/docs/guides/local-development).

## SQL migrations

Use `supabase/migrations/` as the source of truth for application tables, views, functions, grants, and policies. Write each change in a timestamped SQL file named `<timestamp>_<description>.sql`. Let the CLI generate the timestamp and use a short, descriptive name in `snake_case`. The CLI creates the directory with the first migration. Leave service-managed schemas such as `auth`, `storage`, and `realtime` under Supabase's control. [Supabase migration guide](https://supabase.com/docs/guides/local-development/database-migrations)

### Create and apply a migration

With the local stack running, work from the repository root. Use `migration new` to create the file, then write and review its SQL before applying it.

```bash
npx supabase migration new describe_the_change
```

```bash
npx supabase migration up
npx supabase migration list
```

In the project's Supabase CLI version, these commands target the local stack by default. Check the `Target:` line. `migration up` applies pending files in timestamp order. `migration list` compares the repository's migration versions with the database's history. Commit each migration with the application change that needs it. [Supabase CLI target selection](https://supabase.com/docs/guides/local-development/local-and-hosted-projects)

### Inspect drift and correct migrations

After applying pending migrations, compare the live application schema with a scratch database built from the repository's migrations.

```bash
npx supabase db diff --schema public
```

Review any reported difference and capture intentional Studio or SQL edits in a reviewed migration. If a change already exists locally, validate that migration by replaying it from a clean database. For an unpublished draft migration, edit the file and replay it locally. Once a migration is shared or applied in a shared environment, preserve the file and its timestamp. Correct it with a new forward migration. If the file and database histories disagree, investigate the cause before changing the history. [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-diff)

### Recreate the local database

`db reset` recreates the local database from migrations. It discards local data and untracked schema changes. Use it after confirming the target and saving any local data you need. Obtain approval before executing a destructive reset.

```bash
npx supabase db reset
```

When seeding is enabled, reset loads the configured seed data after running migrations. Use `npx supabase db reset --no-seed` when you need to verify schema replay alone. Check `npx supabase migration list` after a reset. [Supabase local migration guide](https://supabase.com/docs/guides/local-development/database-migrations)

### Development seed data

Seeding is disabled because the project has no fixtures to load. When a feature needs repeatable local data, add `supabase/seed.sql` and enable `db.seed.enabled` in [`config.jsonc`](config.jsonc) in the same change. Keep schema changes in migrations and keep the seed file limited to synthetic development records. Use stable fixture values where tests need predictable results. Keep production data, personal information, and credentials out of seed files. [Supabase seeding guide](https://supabase.com/docs/guides/local-development/seeding-your-database)

### Database conventions

- Use `snake_case` for tables and columns. Give each table a primary key, typically `id`, and name foreign-key columns after the referenced entity, such as `event_id`. Choose delete behavior with the data lifecycle in mind.
- Enforce required values, uniqueness, references, and valid ranges in PostgreSQL with `NOT NULL`, `UNIQUE`, foreign keys, and `CHECK` constraints as appropriate. Add indexes for actual lookup, join, or ordering patterns. Check the query plan when performance warrants it.
- Review effective grants and grant roles only the operations they need. Keep RLS enabled on every Data API table and version its policies with the table. Grants control which operations a role can attempt. RLS controls which rows those operations can touch. Verify both as the relevant roles and keep service-role credentials on trusted servers. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)
- For event-owned rows, use an event foreign key and check access to that event using the caller's trusted identity and stored membership or ownership. Apply the check to reads and writes, including an update that would move a row to a different event. Keep references between event-owned rows within the same event. Verify that a caller with access to one event is denied access to another.
- Prefer small, backward-compatible changes. Review locks, constraints, and data loss before applying a migration. For a change that needs a backfill, add the new structure, populate and verify it, then tighten constraints or remove obsolete fields in a later migration. Confirm how affected data can be restored before approving a destructive change.

### Future hosted releases

After the local replay and review, apply the same committed SQL files to staging first, then production through an approved release. When targeting a linked project, verify the project reference and review `npx supabase db push --remote --dry-run`. Run `npx supabase db push --remote` only after approval and verify the result with `npx supabase migration list --remote`. Keep development seed data out of hosted releases. [Supabase migration guide](https://supabase.com/docs/guides/local-development/database-migrations)
