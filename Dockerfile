FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node dist/ ./dist/
COPY --chown=node:node server/ ./server/
ENV HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server/index.mjs"]
