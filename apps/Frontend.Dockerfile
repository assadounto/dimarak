FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package*.json ./
RUN --mount=type=cache,id=dimarak-frontend-npm,target=/root/.npm npm ci --prefer-offline --no-audit --no-fund
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_CONSOLE_URL=https://apps.dimarak.com/
ARG NEXT_PUBLIC_CONTACT_EMAIL=hello@dimarak.com
COPY next.config.mjs postcss.config.mjs tsconfig.json distribute.mjs ./
COPY pages ./pages
COPY shared ./shared
COPY website ./website
COPY emailpad/ui ./emailpad/ui
COPY launchpad/ui ./launchpad/ui
RUN npm run build && chmod -R a+rX */web-dist

FROM node:24-bookworm-slim AS website
WORKDIR /app
COPY website/server.mjs ./
COPY --from=frontend /build/website/web-dist ./web-dist
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3050/').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.mjs"]

FROM node:24-bookworm-slim AS emailpad
WORKDIR /app
COPY emailpad/package*.json ./
RUN npm ci --omit=dev
COPY emailpad/src ./src
COPY --from=frontend /build/emailpad/web-dist ./web-dist
RUN chmod -R a+rX src && mkdir -p data && chown node:node data
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3042/api/session').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","src/server.js"]

FROM node:24-bookworm-slim AS launchpad
WORKDIR /app
COPY launchpad/ ./
COPY --from=frontend /build/launchpad/web-dist ./web-dist
RUN mkdir -p data && chown node:node data && npm pack --ignore-scripts
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3044/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","web.mjs"]
