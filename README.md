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

All four frontends use the Next.js App Router, TypeScript and Tailwind 4. Add a route in the relevant app’s `src/app/<route>/page.tsx`. The console runs with Next.js. The website, EmailPad and Launchpad each export to their own generated `web-dist/` folder, served by their Node server.

After editing a static frontend, run `npm run build:website`, `npm run build:emailpad` or `npm run build:launchpad` and restart that server to pick up the new assets. Use `npm run build:web` to build all three.

Launchpad's web server requires `DIMARAK_SERVICE_SECRET` and a working account API. For local development use separate test credentials.

## Where to make changes

| Directory | Responsibility |
| --- | --- |
| [apps/website/src/app](apps/website/src/app) | Public website routes and metadata |
| [packages/ui](packages/ui) | Shared navigation, theme switch, panels, metrics and charts |
| [apps/website](apps/website) | Components in `src/components/`, styles in `src/styles/` and assets in `public/` |
| [apps/console/src/app](apps/console/src/app) | Console navigation and session state in `page.tsx`, screens in `views/`, reusable controls in `components/` |
| [apps/api/src](apps/api/src) | Server startup in `main.ts`, HTTP endpoints in `controller.ts`, account and access rules in separate modules |
| [apps/accounts](apps/accounts) | Keycloak realm, themes and login checks |
| [apps/emailpad](apps/emailpad) | React mail screens in `src/components/`, delivery and mailbox APIs in `src/` |
| [apps/launchpad](apps/launchpad) | CLI in `cli/`, backend in `web/`, React screens and forms in `src/components/`, VPS helpers in `server/` |
| [packages/config](packages/config) | Shared TypeScript and PostCSS settings, static export and serving helpers |
| [packages/types](packages/types) | Shared workspace, session and navigation types |
| [infra/Dockerfile](infra/Dockerfile) | Docker targets for the five Node services |
| [infra/proxy](infra/proxy) | Shared Caddy gateway |

## Dashboard components

The console, EmailPad and VPS Launchpad share the theme and layout in `packages/ui/console-shell.css` and `console-overview.css`. The switch starts with the system theme and remembers a choice in local storage on each product domain. EmailPad and Launchpad use `ProductShell.tsx` for navigation and `ProductTools.tsx` for their action panels.

Use `Distribution.tsx` for donut charts and `History.tsx` for daily totals. EmailPad groups messages by submission date and current delivery status. Launchpad counts each saved plan once, on its latest update date. Both charts use UTC days.

## Extending the console

- Build a screen in `apps/console/src/app/views/`. Use the shared panels, tables, metrics and product grid in `components/`. Navigation groups live in `navigation.ts`.
- Register products in `apps/api/src/catalog.ts`. Use the environment variable name in `secretKey`, or `null` for an unconnected product. Keep the value on the server. A live integration also needs a service, matching environment variables, routing and deployment checks.
- Run Launchpad through its existing entry points, `launchpad.mjs` and `web.mjs`. Its Node tests live under `apps/launchpad/test/`. Run the Python scripts there on Linux to check VPS helpers.

## Check changes

- `npm run build:console` builds the account console.
- `npm run build:api` builds the API into `apps/api/dist/`.

- `npm run check` exports the three frontends, checks TypeScript and runs website, API, console, EmailPad and Launchpad tests.
- `npm run check:stack` validates the Compose file with Docker Compose.
- `vps-launchpad deploy --all --dry-run` previews the local stack from this directory without connecting to a VPS.

Keep `compose.yaml` and `launchpad.stack.json` at the root. Use the [deployment guide](docs/deployment.md) for GitHub releases, existing VPS upgrades and social login setup. Keep live settings and credentials outside Git.
