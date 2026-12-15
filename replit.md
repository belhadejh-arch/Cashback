# CASH BACK

CASH BACK maintains customer rewards and merchant funding accounts; production hosting uses Netlify Functions and the existing Neon database.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Do not push, replace or reset the existing database as part of payment integration.
- Required database secrets: `NEON_DEV_DATABASE_URL` in development, `NEON_DATABASE_URL` in production. Do not substitute the production connection for testing.
- Navio backend configuration and verification steps: `DEPLOYMENT.md`.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

_Populate as you build — non-obvious choices a reader couldn't infer from the code (3-5 bullets)._

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

- OneClick Navio is only for collecting Algerian merchants' balance top-ups. Do not add phone recharge, internet, gift cards or eSIM products.
- Preserve all existing data, pages, customer/merchant/admin roles, and manual funding methods, including the Libya merchant interface.
- QR receipts and confirmed top-ups feed one merchant wallet; keep each source in transaction history without showing separate spendable balances.
- Only super admins and country admins may approve or reject customer invoices; merchants can view their pending invoices but never decide them.
- Libyan merchants use manual funding only; do not offer new PayMaster card checkout. Keep Algerian merchants' Navio integration unchanged.
- Withdrawals of Navio collections belong in the owner's OneClick business account, not a simulated in-app withdrawal system.
- The user now wants real, operational Navio payments only, not Sandbox/payment test transactions. Published environments must reject Sandbox mode and keys. Do not initiate a charge or claim a real payment succeeded without provider confirmation.

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
