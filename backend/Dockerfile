# NestJS backend image. Also used by the one-shot `migrate` service (pnpm + the
# Prisma CLI + ts-node are available for migrate/seed).
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app

# Install deps first for better layer caching.
COPY package.json pnpm-lock.yaml ./
# INSECURE_TLS=true only for networks with SSL inspection whose corporate CA is
# not in the container trust store. Leave false (default) for normal builds.
ARG INSECURE_TLS=false
RUN if [ "$INSECURE_TLS" = "true" ]; then export NODE_TLS_REJECT_UNAUTHORIZED=0; pnpm config set strict-ssl false; fi; \
    pnpm install --frozen-lockfile

# Build: generate Prisma client + compile to dist/.
COPY . .
RUN pnpm prisma:generate && pnpm build

ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "dist/main.js"]
