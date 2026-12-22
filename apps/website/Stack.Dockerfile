FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
RUN chmod -R a+rX assets
USER node
HEALTHCHECK --interval=15s --timeout=6s --start-period=15s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:3050/').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.mjs"]