FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p data && chown node:node data && sed -i 's|http://127.0.0.1:3040|https://apps.dimarak.com|g' public/index.html
USER node
CMD ["node","src/server.js"]
