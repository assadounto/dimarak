FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN chmod -R a+rX api app
FROM base AS api
RUN npx --no-install tsc -p tsconfig.api.json
USER node
CMD ["node","dist-api/main.js"]
FROM base AS console
ENV NEXT_PUBLIC_SITE_URL=https://dimarak.com/ API_INTERNAL_URL=http://api:4100
RUN npx --no-install next build && chown -R node:node .next
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=20s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3040/').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","3040"]