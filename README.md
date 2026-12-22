# Dimarak

Dimarak runs the public website, account console, EmailPad and VPS Launchpad from one repository.

## Run locally

Use Node.js 24 or later and npm. From the repository root, run `npm run setup` once to install the platform and EmailPad dependencies from their lockfiles. Each app keeps its own Docker build context.

Start the API and console in separate terminals. With the default local settings you can sign in using demo mode at [127.0.0.1:3040](http://127.0.0.1:3040). Keep demo mode on loopback.

| Command | Starts |
| --- | --- |
| `npm run dev:api` | NestJS API on port 4100 |
| `npm run dev:console` | Next.js console on port 3040 |
| `npm run dev:website` | Public website on port 3050 |
| `npm run dev:emailpad` | EmailPad server |
| `npm run dev:launchpad` | Launchpad web app |

## Where to make changes

| Directory | Responsibility |
| --- | --- |
| [apps/website](apps/website) | Public pages, site styles and assets |
| [apps/platform/app](apps/platform/app) | Console navigation and session state in `page.tsx`, screens in `views/`, reusable controls in `components/` |
| [apps/platform/api](apps/platform/api) | Server startup in `main.ts`, HTTP endpoints in `controller.ts`, account and access rules in separate modules |
| [apps/platform/deploy](apps/platform/deploy) | Platform builds, account realm and login checks |
| [apps/emailpad](apps/emailpad) | Email service and delivery integrations |
| [apps/launchpad](apps/launchpad) | CLI in `cli/`, backend in `web/`, browser assets in `web-public/`, VPS helpers in `server/` |
| [infra/proxy](infra/proxy) | Shared Caddy gateway |

## Extending the console

- Build a screen in `apps/platform/app/views/`. Use the shared panels, tables, metrics and product grid in `components/`. Navigation groups live in `navigation.ts`.
- Register products in `apps/platform/api/catalog.ts`. Use the environment variable name in `secretKey`, or `null` for an unconnected product. Keep the value on the server. A live integration also needs a service, matching environment variables, routing and deployment checks.
- Run Launchpad through its existing entry points, `launchpad.mjs` and `web.mjs`. Its Node tests live under `apps/launchpad/test/`. Run the Python scripts there on Linux to check VPS helpers.

## Check changes

- `npm run check` type-checks the platform and runs website, platform, EmailPad and Launchpad tests.
- `npm run check:stack` validates the Compose file with Docker Compose.
- `vps-launchpad deploy --all --dry-run` previews the local stack from this directory without connecting to a VPS.

Keep `compose.yaml` and `launchpad.stack.json` at the root. Use the [deployment guide](docs/deployment.md) for GitHub releases, existing VPS upgrades and social login setup. Keep live settings and credentials outside Git.
