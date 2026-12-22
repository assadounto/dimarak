FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN chmod -R a+rX src public
RUN mkdir -p data && chown node:node data && sed -i 's|http://127.0.0.1:3040|https://apps.dimarak.com|g' public/index.html
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3042/api/session').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","src/server.js"]