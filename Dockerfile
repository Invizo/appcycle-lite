# syntax=docker/dockerfile:1.7
# Pinned by digest. Update it on purpose.
ARG NODE_IMAGE=node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1
# Prisma needs openssl, and tini passes on stop signals.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS manifests
RUN npm install -g pnpm@10.30.3 --no-fund --no-audit
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma/schema.prisma prisma/

FROM manifests AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && rm -rf .next/cache .next/dev

FROM manifests AS modules
RUN pnpm install --frozen-lockfile --prod

FROM base
ENV NODE_ENV=production PORT=3000
COPY --from=modules /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/public ./public
COPY package.json next.config.mjs LICENSE ./
COPY prisma ./prisma
COPY tools/start.mjs tools/reset-password.mjs ./tools/
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "tools/start.mjs"]
