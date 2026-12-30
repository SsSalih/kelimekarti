FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Same version number as the phone app; scripts/sunucu-guncelle.sh fills it in
ARG VITE_APP_VERSION=""
RUN VITE_APP_VERSION="$VITE_APP_VERSION" npm run build

FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV DB_PATH=/app/data/murekkep.db
ENV DIST_DIR=/app/dist

COPY --from=builder /app/dist ./dist
COPY server ./server

RUN mkdir -p /app/data /app/yedek-kopya

VOLUME ["/app/data"]

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Starts as root only to hand the mounted folders to the "node" user, then gives up its rights
CMD ["sh", "-c", "chown -R node:node /app/data /app/yedek-kopya; exec setpriv --reuid=node --regid=node --init-groups node server/index.mjs"]
