# Vowed — Claude Code Instructions

@AGENTS.md

This file holds only Claude-specific guidance. Engineering rules, scope discipline, git safety and the completion-report format are in AGENTS.md and apply unchanged.

## Where to find context

| Need                                                | Source                                                     |
| --------------------------------------------------- | ---------------------------------------------------------- |
| Current branch, open work, test results, next steps | [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md#current-state)     |
| Product, users, requirements, decisions, roadmap    | [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md)                   |
| Routes, local setup, test and build commands        | [README.md](README.md)                                     |
| Database, migrations, Auth roles, API contracts     | [supabase/README.md](supabase/README.md)                   |
| Database design, naming, decisions, migration order | [supabase/DATABASE_DESIGN.md](supabase/DATABASE_DESIGN.md) |
| Individual tickets and acceptance criteria          | Kaneo (ask for the ticket if not provided)                 |

Read the relevant sources before implementing a ticket. If a ticket's requirements are not available, ask for them instead of inferring them.

## Frontend

- Stay within Angular, standalone components and SCSS. Use Signals and RxJS where they fit the problem.
- Do not introduce React, Next.js, Tailwind CSS, shadcn/ui or another UI framework or component library without approval.
- Reuse the design tokens in [src/styles.scss](src/styles.scss) rather than new hard-coded values:
  - `.vowed-surface` tokens (`--vowed-*`) for the public site, login and admin/couple portals.
  - `:root` tokens (`--color-*`, `--space-*`, `--font-*`) for the guest experience.
- Design requirements are in PROJECT_CONTEXT.md. Get the feature working first, then refine the visuals.

## Backend integration

- Obtain the Supabase client with `inject(SUPABASE_CLIENT)`. Do not create another client. The factories in [supabase-client.ts](src/app/core/supabase/supabase-client.ts) are the only exceptions.
- Call the documented contracts in supabase/README.md. Change a contract only when the ticket requires it, and update that README in the same change.
- Authorization and business rules belong in PostgreSQL (grants, RLS, RPCs) and Edge Functions. Angular may mirror validation for usability but is never the enforcement point.

## Skills and tools

Skills and plugins are optional aids. Use only those available in the current session, and say so when a step they would cover was not done. Project requirements override any skill's recommendations.

- **Frontend Design** and **UI/UX Pro Max**: use them for visual hierarchy, layout, typography, accessibility, responsive design, UX and design reasoning. Do not adopt their framework-specific output (for example, UI/UX Pro Max's Tailwind/shadcn styling). Translate guidance into Angular templates and existing SCSS tokens.
- **/simplify**: use after an implementation when it would make changed code easier to read. Do not use it to refactor unrelated code.
- **/code-review** and **/security-review**: use before handing over changes that touch Auth, RLS, Edge Functions or customer data.
- **Framework documentation**: if a documentation tool such as Context7 is available, use it for current Angular and Supabase APIs. Otherwise cite official documentation and flag uncertainty.
- **Browser verification**: only claim it if a browser tool actually ran against the app. Otherwise, report verification as builds, type checks and tests, and list the manual browser checks still required.
