FROM node:24-bookworm-slim AS dependencies
WORKDIR /build
COPY package*.json ./
RUN --mount=type=cache,id=dimarak-frontend-npm,target=/root/.npm npm ci --prefer-offline --no-audit --no-fund
ENV NEXT_TELEMETRY_DISABLED=1

FROM dependencies AS api
COPY apps/api ./apps/api
RUN npm run build:api && chmod -R a+rX apps/api/dist
WORKDIR /build/apps/api
USER node
CMD ["node","dist/main.js"]

FROM dependencies AS console
COPY packages ./packages
COPY apps/console ./apps/console
ENV NEXT_PUBLIC_SITE_URL=https://dimarak.com/ API_INTERNAL_URL=http://api:4100
RUN npm run build:console && chown -R node:node apps/console/.next
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=20s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3040/').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","node_modules/next/dist/bin/next","start","apps/console","-H","0.0.0.0","-p","3040"]

FROM dependencies AS website-build
ARG NEXT_PUBLIC_CONSOLE_URL=https://apps.dimarak.com/
ARG NEXT_PUBLIC_CONTACT_EMAIL=hello@dimarak.com
COPY packages ./packages
COPY apps/website/src ./apps/website/src
COPY apps/website/*.config.mjs apps/website/tsconfig.json ./apps/website/
COPY apps/website/public ./apps/website/public
RUN npm run build:website && chmod -R a+rX apps/website/web-dist

FROM dependencies AS emailpad-build
COPY packages ./packages
COPY apps/emailpad/src ./apps/emailpad/src
COPY apps/emailpad/*.config.mjs apps/emailpad/tsconfig.json ./apps/emailpad/
RUN npm run build:emailpad && chmod -R a+rX apps/emailpad/web-dist

FROM dependencies AS launchpad-build
COPY packages ./packages
COPY apps/launchpad/src ./apps/launchpad/src
COPY apps/launchpad/*.config.mjs apps/launchpad/tsconfig.json ./apps/launchpad/
RUN npm run build:launchpad && chmod -R a+rX apps/launchpad/web-dist

FROM node:24-bookworm-slim AS website
WORKDIR /app
COPY apps/website/server.mjs ./
COPY --from=website-build /build/apps/website/web-dist ./web-dist
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3050/').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.mjs"]

FROM node:24-bookworm-slim AS emailpad
WORKDIR /app
COPY apps/emailpad/package*.json ./
RUN npm ci --omit=dev
COPY apps/emailpad/src/*.js ./src/
COPY --from=emailpad-build /build/apps/emailpad/web-dist ./web-dist
RUN chmod -R a+rX src && mkdir -p data && chown node:node data
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3042/api/session').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","src/server.js"]

FROM node:24-bookworm-slim AS launchpad
WORKDIR /app
COPY apps/launchpad/package*.json ./
RUN --mount=type=cache,id=dimarak-frontend-npm,target=/root/.npm npm ci --ignore-scripts --omit=optional --omit=dev --no-audit --no-fund
COPY apps/launchpad/*.mjs apps/launchpad/package.json apps/launchpad/github-app.example.json apps/launchpad/WEB-DEPLOYMENT.md ./
COPY apps/launchpad/cli ./cli
COPY apps/launchpad/server ./server
COPY apps/launchpad/web ./web
COPY --from=launchpad-build /build/apps/launchpad/web-dist ./web-dist
RUN mkdir -p data && chown node:node data && npm pack --ignore-scripts
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3044/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","web.mjs"]
