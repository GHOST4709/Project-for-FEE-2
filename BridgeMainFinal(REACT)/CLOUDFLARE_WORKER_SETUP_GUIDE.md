# Bridge Cloudflare Worker Setup Guide

**Prepared:** 2026-12-12  
**Project folder:** `BridgeMainFinal(REACT)`  
**Database plan:** AWS RDS for MySQL, connected through Cloudflare Hyperdrive

This guide is intended to be given to an AI assistant that will walk the project owner through setup in the Cloudflare dashboard and terminal. The assistant should explain each step, check the current screen and files before giving instructions, and let the owner enter account credentials directly into the relevant provider UI.

## Instructions for the AI assistant using this guide

Guide the owner one stage at a time. Ask for the result of a step before continuing when the next step depends on it. Do not ask the owner to paste passwords, database connection strings, API tokens, or recovery codes into chat. Do not create or change billable resources, buy a plan, change DNS, or deploy to a production domain without the owner's explicit approval.

The approved design is **MySQL + Hyperdrive**. Do not switch to MongoDB, D1, or another database without asking. AWS database provisioning and Cloudflare setup were deferred until the owner is ready. Before creating an AWS RDS instance, first present the proposed development configuration and cost estimate for approval.

If the owner does not yet have a development database, explain that Cloudflare can deploy the frontend and Worker health route without it, but database-backed API routes will return `503 database_unavailable` until the database and Hyperdrive binding are ready. Do not try to work around that by adding credentials to the source code.

## Architecture and current repository state

The app is a React/Vite single-page application and a Cloudflare Worker in the same project. Cloudflare's Vite plugin builds the app assets; the Worker handles `/api/*` and serves the SPA. The intended live path is:

```text
Browser → React assets and /api on the same Worker origin
        → Worker API → HYPERDRIVE binding → AWS RDS MySQL
```

Relevant files and current settings:

| File | Current role |
| --- | --- |
| `wrangler.jsonc` | Worker name `bridge-campus`, entry point `./worker/index.js`, SPA asset fallback, and `/api` Worker routing. It does not yet have a Hyperdrive binding. |
| `vite.config.js` | Configures React and `@cloudflare/vite-plugin`. |
| `worker/db.js` | Opens a `mysql2/promise` connection using `env.HYPERDRIVE`; returns a controlled 503 if the binding is absent. |
| `worker/index.js` | Worker API routes and `/api/health`. |
| `package.json` | Has `dev`, `build`, and `preview` scripts; it currently has no `deploy` script. It includes `mysql2`, Wrangler, and the Cloudflare Vite plugin. |
| `migrations/` | SQL migrations `0001` through `0004`, to be applied manually to the development database in order. |

The Worker routes currently cover auth, Carpool, Thrift, Rooms & PG, Tech Fix, Community, and moderation. Email verification delivery is a separate optional `EMAIL_SENDER` service binding and is not configured yet. The project has a Vercel SPA rewrite too; deploying only the API on a different origin will not make the current relative `/api` requests reach it. For the first live setup, deploy the full Vite app and Worker together to one Cloudflare origin.

The project uses Wrangler configuration and the Cloudflare Vite plugin v1 workflow. Do not migrate it to the newer Vite plugin v2 or `cloudflare.config.ts` as part of setup unless the owner explicitly requests that change.

## Stage 1: Confirm prerequisites

Before configuring Hyperdrive, confirm that the owner has an **approved development-only** MySQL database and has these values available in their AWS console or password manager:

- RDS hostname/endpoint
- Port `3306`
- Database/schema name
- A dedicated Worker database username and password
- The selected network access method and approved security-group rules

Do not create RDS as part of Cloudflare setup. RDS may incur AWS charges. Review the cost and configuration with the owner before provisioning it.

Use a separate migration/admin account to apply schema changes. The Worker database user should have only the required data permissions (`SELECT`, `INSERT`, `UPDATE`, and `DELETE`) on the app tables; it should not have schema-changing permissions such as `CREATE`, `ALTER`, or `DROP`.

### Network and security gate

Hyperdrive must be able to reach the MySQL endpoint. Confirm the selected AWS networking method before changing RDS accessibility:

- If the approved design uses a publicly reachable RDS endpoint, restrict its security group to Cloudflare's current published egress IP ranges on TCP `3306` only. Never use `0.0.0.0/0` for MySQL ingress.
- If the database is private-only, stop and explain that private connectivity needs a supported option such as Cloudflare Tunnel or Workers VPC. Do not make the database public or change the approved network design without the owner's decision.
- Keep TLS enabled and follow AWS RDS guidance for the selected connection method.

Cloudflare's egress ranges can change. Look them up from the current official Cloudflare IP range page at setup time; do not copy an old list from this file or a third-party blog.

## Stage 2: Create a development Hyperdrive configuration

In the Cloudflare dashboard, open **Storage & databases → Hyperdrive** and create a configuration for the development database. The dashboard labels can change; follow the current UI and official docs if they differ.

Use a clear development name such as `bridge-campus-dev-db`. Enter the approved MySQL endpoint, port `3306`, database name, and the dedicated Worker database account. Enter the password directly in the Cloudflare dashboard; do not put it in chat, a source file, `.env`, or a command shown in terminal history.

**Disable Hyperdrive query caching for this app's initial configuration.** The app reads sessions, permissions, Community votes, ride requests, and recently updated listings. Hyperdrive's default read cache can return stale results after writes. If the dashboard does not expose a cache setting, create the configuration and then disable caching in its settings or use the non-secret Wrangler command:

```powershell
npx wrangler hyperdrive update <HYPERDRIVE_CONFIG_ID> --caching-disabled
```

Confirm Hyperdrive's connection check succeeds before proceeding. If it fails, check the endpoint, credentials, TLS, and approved security-group rule; do not open the database to the whole internet as a troubleshooting shortcut.

## Stage 3: Add the Hyperdrive binding to this project

Work from the project folder, not the repository's outer folder:

```powershell
Set-Location 'C:\Users\Abhishek Sharma\My Frist Project\ProjectForFEE-2\BridgeMainFinal(REACT)'
```

Add the Hyperdrive ID to the existing `wrangler.jsonc` without replacing its current name, entry point, compatibility date, or asset routing. The binding name must be exactly `HYPERDRIVE` because `worker/db.js` reads `env.HYPERDRIVE`:

```jsonc
"hyperdrive": [
  {
    "binding": "HYPERDRIVE",
    "id": "<HYPERDRIVE_CONFIG_ID>"
  }
]
```

The ID is a configuration identifier, not a database password. Keep database credentials in Hyperdrive. Do not add `localConnectionString` with a real database password to a committed configuration file. If local database testing is needed, use a development database and an ignored local secret file or the documented Hyperdrive local-connection environment variable.

The current `compatibility_date` is `2026-12-06`, and the current `mysql2` dependency is newer than Cloudflare's minimum for Hyperdrive. Cloudflare's current docs say Node.js compatibility is enabled by default for compatibility dates on or after `2026-08-04`; do not change the date or add flags unless Wrangler's current validation requires it.

## Stage 4: Apply the database migrations

The Worker does **not** apply migrations automatically. Confirm the target is the development database, then apply these files in numeric order using an approved MySQL client or AWS database tool:

1. `migrations/0001_identity_and_listings.sql`
2. `migrations/0002_community.sql`
3. `migrations/0003_carpool_schedule_and_requests.sql`
4. `migrations/0004_campus_directories.sql`

Use the separate migration/admin database account. Do not run the files against a production database. The migration guide is `migrations/README.md`.

## Stage 5: Build, preview, and deploy

From `BridgeMainFinal(REACT)`, the expected initial CLI sequence is:

```powershell
npx wrangler login
npx wrangler whoami
npm ci
npm run build
npm run preview
```

`npm ci` is for a fresh checkout or dependency refresh; it can be skipped when dependencies are already installed. `wrangler whoami` should show the Cloudflare account the owner intends to use. Stop if the wrong account is selected or if the Worker name `bridge-campus` is already used by an unrelated project. The Cloudflare Vite plugin writes deployment configuration into the build output; run `npm run build` before `npx wrangler deploy`. The current project has no `npm run deploy` script.

`npm run preview` keeps running while previewing. Review the app locally, then stop the preview with `Ctrl+C`. Only after the owner is satisfied and confirms the development deployment, run:

```powershell
npx wrangler deploy
```

Review the account, Worker name, and any billing or plan prompts before deployment. For an initial development deployment, use the generated `workers.dev` URL. Do not attach a custom production domain, change DNS, or configure production database resources as part of this first development setup.

Because the app and Worker assets are deployed together, the SPA and `/api` share an origin. If the owner later keeps the frontend on Vercel, separately plan a same-origin API proxy before switching the app to live Worker APIs; the existing Vercel SPA rewrite alone does not proxy `/api` to Cloudflare.

## Stage 6: Verify the development deployment

Use the URL printed by Wrangler:

1. Open `https://<WORKER_URL>/api/health`. Expect JSON with `status: "ok"`. This checks Worker liveness only; it does not check the database.
2. Open `https://<WORKER_URL>/api/rooms` and `/api/shops`. After the binding and migrations are ready, expect paginated JSON containing the seeded directory records.
3. Check `/api/rides`, `/api/thrift`, and `/api/community/categories` for database-backed responses.
4. If an endpoint reports `503 database_unavailable`, confirm the `HYPERDRIVE` binding was added to the deployed configuration. If it reports a database error, check the migrations and database permissions.
5. For deployment logs, use `npx wrangler tail` from the project folder. Do not paste logs containing credentials or personal data into a public issue or chat.

New live accounts can sign in before email delivery is configured, but they cannot post or vote in Community until their email is verified. The existing `EMAIL_SENDER` binding is an optional service integration; do not treat it as a plain email API token. Configure an email provider in a separate step when the owner is ready.

## Keep development and production separate

Use separate Worker environments/configurations, Hyperdrive configurations, database users, and databases for development and production. Do not point the development Worker at production data. Production custom domains, DNS changes, backups, deletion protection, email delivery, and production deployment require a separate review and owner approval.

## Official references

- [Cloudflare React + Vite deployment guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/)
- [Cloudflare Hyperdrive MySQL guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-mysql/)
- [Cloudflare Hyperdrive guide for AWS RDS MySQL](https://developers.cloudflare.com/hyperdrive/examples/connect-to-mysql/mysql-database-providers/aws-rds-aurora/)
- [Cloudflare Hyperdrive setup and bindings](https://developers.cloudflare.com/hyperdrive/get-started/)
- [Cloudflare Hyperdrive query caching](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)
- [Cloudflare Hyperdrive networking FAQ](https://developers.cloudflare.com/hyperdrive/reference/faq/)
- [Cloudflare official IP ranges](https://www.cloudflare.com/ips/)

Cloudflare dashboard labels, command behavior, compatibility defaults, and networking guidance can change. The AI assistant should re-check the linked official docs during setup.
