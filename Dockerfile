FROM node:20-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4173

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates curl tesseract-ocr tesseract-ocr-eng \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci --omit=dev

COPY web/package*.json ./web/
RUN cd web && npm ci --include=dev

COPY server.js db.js ./
COPY lib ./lib
COPY public ./public
COPY browser-extension ./browser-extension
COPY scripts ./scripts
COPY release-assets ./release-assets
COPY docs/shipping-services ./docs/shipping-services
COPY web ./web

ARG SENTRY_ORG=buysupply
ARG SENTRY_PROJECT=dataplus
ARG SENTRY_RELEASE
RUN --mount=type=secret,id=sentry_auth_token \
    cd web && \
    if [ -f /run/secrets/sentry_auth_token ]; then \
      export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)"; \
    fi && npm run build

COPY generated ./generated

RUN mkdir -p /app/data /app/logos /app/logs /app/outputs

EXPOSE 4173

CMD ["node", "server.js"]
