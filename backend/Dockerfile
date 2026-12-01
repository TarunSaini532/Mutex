# Stage 1: Build
FROM node:20-alpine AS builder
WORKDIR /app

# Prisma on Alpine requires OpenSSL to resolve engine binaries correctly
RUN apk add --no-cache openssl

# Install dependencies first (separate layer for cache efficiency)
COPY package*.json ./
RUN npm ci

# Copy Prisma schema and generate the client
COPY prisma ./prisma
RUN npx prisma generate

# Copy source, build scripts and compile TypeScript + Lua assets
COPY tsconfig.json ./
COPY scripts/copy-assets.js ./scripts/copy-assets.js
COPY src ./src
RUN npm run build

# Stage 2: Runtime
FROM node:20-alpine AS runner
WORKDIR /app

RUN apk add --no-cache openssl

ENV NODE_ENV=production

# Only copy production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy generated Prisma client and pinned CLI from builder (avoids runtime npx downloads)
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/.bin/prisma ./node_modules/.bin/prisma

# Copy compiled JavaScript output and Prisma schema/migrations
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma

# Expose the backend port
EXPOSE 3001

# Run migrations with pinned local Prisma CLI, then start server
CMD ["sh", "-c", "node ./node_modules/prisma/build/index.js migrate deploy && node dist/server.js"]
