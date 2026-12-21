FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
RUN mkdir -p data && chown node:node data && npm pack --ignore-scripts && sed -i 's|http://127.0.0.1:3040|https://apps.dimarak.com|g' web-public/index.html
USER node
CMD ["node","web.mjs"]
