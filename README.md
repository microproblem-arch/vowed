## Local Backend Development

### Prerequisites

- Node.js
- npm
- Docker Desktop
- Supabase CLI

### Initialise and Start Backend

```bash
npm install
npx supabase start
```

### Check Backend Status

```bash
npx supabase status
```

### Stop Backend

```bash
npx supabase stop
```

### Local Services

| Service | URL |
|---|---|
| Supabase API | http://127.0.0.1:54321 |
| PostgreSQL | 127.0.0.1:54322 |
| Supabase Studio | http://127.0.0.1:54323 |
| Mailpit | http://127.0.0.1:54324 |

### Development Environment

- Backend: Local Supabase
- Database: PostgreSQL 17.12
- Container Runtime: Docker
- Hosted Staging Project: vowed-staging

### Security Notes

- Do not commit privileged credentials.
- Do not expose secret keys in Angular.
- Database schema changes must use SQL migrations.
- Local development must not use production customer data.

### Known Warnings

- Missing seed.sql during initial setup.
- Windows Docker analytics configuration warning.

These warnings do not prevent core development
when the required backend services are healthy.
