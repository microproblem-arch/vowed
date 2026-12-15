# Supabase

See the [root development guide](../README.md#local-backend-development) for prerequisites, startup, service URLs, and Angular connectivity checks.

[`config.jsonc`](config.jsonc) defines the local `vowed` stack, including service ports and the database major version. Keep shared backend configuration, migrations, functions, and seed data under version control. Keep local CLI state such as `.temp/` and secret files such as `functions/.env` out of commits.

For CLI commands, run `npx supabase --help` or see the [Supabase local development guide](https://supabase.com/docs/guides/local-development).
