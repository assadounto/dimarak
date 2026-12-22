# Dimarak

Dimarak runs the public website, account console, EmailPad and VPS Launchpad from one repository.

## Run locally

Use Node.js 24 or later and npm. From the repository root, run `npm run setup` once to install locked dependencies from the root and EmailPad packages, then build the three static frontends.

Start the API and console in separate terminals. With the default local settings you can sign in using demo mode at [127.0.0.1:3040](http://127.0.0.1:3040). Keep demo mode on loopback.

| Command | Starts |
| --- | --- |
| `npm run dev:api` | NestJS API on port 4100 |
| `npm run dev:console` | Next.js console on port 3040 |
| `npm run dev:website` | Public website on port 3050 |
| `npm run dev:emailpad` | EmailPad server |
| `npm run dev:launchpad` | Launchpad web app |

After editing the website or product UIs, run `npm run build:web` and refresh the page. The Next.js Pages Router generates the public site, EmailPad and Launchpad with TypeScript and Tailwind 4. Each Node server serves its own export at the root of its domain. For new pages, add a route to `packages/config/distribute.mjs`. Exports in `apps/*/web-dist` are generated and excluded from Git.

The product screens start in `apps/emailpad/ui/App.tsx` and `apps/launchpad/ui/App.tsx`. Their entry files in `apps/website/pages/` let Next.js build all three static frontends together.

The account console uses its own Next.js App Router build. Launchpad's web server requires `DIMARAK_SERVICE_SECRET` and a working account API. For local development use separate test credentials.

## Where to make changes

| Directory | Responsibility |
| --- | --- |
| [apps/website/pages](apps/website/pages) | Public routes, EmailPad and Launchpad page entry points |
| [packages/ui](packages/ui) | Shared sign-in, navigation, tables and Tailwind theme |
| [apps/website](apps/website) | Public pages, site styles and assets |
| [apps/console/app](apps/console/app) | Console navigation and session state in `page.tsx`, screens in `views/`, reusable controls in `components/` |
| [apps/api/src](apps/api/src) | Server startup in `main.ts`, HTTP endpoints in `controller.ts`, account and access rules in separate modules |
| [apps/accounts](apps/accounts) | Keycloak realm, themes and login checks |
| [apps/emailpad](apps/emailpad) | React mail screens in `ui/`, delivery and mailbox APIs in `src/` |
| [apps/launchpad](apps/launchpad) | CLI in `cli/`, backend in `web/`, React screens and forms in `ui/`, VPS helpers in `server/` |
| [packages/config](packages/config) | Shared TypeScript and PostCSS settings, static export and serving helpers |
| [packages/types](packages/types) | Shared workspace, session and navigation types |
| [infra/Dockerfile](infra/Dockerfile) | Docker targets for the five Node services |
| [infra/proxy](infra/proxy) | Shared Caddy gateway |

## Extending the console

- Build a screen in `apps/console/app/views/`. Use the shared panels, tables, metrics and product grid in `components/`. Navigation groups live in `navigation.ts`.
- Register products in `apps/api/src/catalog.ts`. Use the environment variable name in `secretKey`, or `null` for an unconnected product. Keep the value on the server. A live integration also needs a service, matching environment variables, routing and deployment checks.
- Run Launchpad through its existing entry points, `launchpad.mjs` and `web.mjs`. Its Node tests live under `apps/launchpad/test/`. Run the Python scripts there on Linux to check VPS helpers.

## Check changes

- `npm run build:console` builds the account console.
- `npm run build:api` builds the API into `apps/api/dist/`.

- `npm run check` exports the three frontends, checks TypeScript and runs website, API, console, EmailPad and Launchpad tests.
- `npm run check:stack` validates the Compose file with Docker Compose.
- `vps-launchpad deploy --all --dry-run` previews the local stack from this directory without connecting to a VPS.

Keep `compose.yaml` and `launchpad.stack.json` at the root. Use the [deployment guide](docs/deployment.md) for GitHub releases, existing VPS upgrades and social login setup. Keep live settings and credentials outside Git.
