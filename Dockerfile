FROM node:22-alpine

WORKDIR /app
RUN chown node:node /app

ENV NODE_ENV=production \
    PORT=3000

USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node server.js startup-port.js lan-peers.js ./
COPY --chown=node:node lang ./lang
COPY --chown=node:node games ./games
COPY --chown=node:node bots ./bots
COPY --chown=node:node public ./public

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
