FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
RUN chmod -R a+rX web-public
RUN mkdir -p data && chown node:node data && npm pack --ignore-scripts && sed -i 's|http://127.0.0.1:3040|https://apps.dimarak.com|g' web-public/index.html
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3044/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","web.mjs"]