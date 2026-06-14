FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY landingwebsite/package.json ./landingwebsite/
RUN pnpm install --frozen-lockfile 2>/dev/null || pnpm install

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/landingwebsite/node_modules ./landingwebsite/node_modules
COPY . .
ARG NEXT_PUBLIC_SITE_URL=http://localhost
ARG NEXT_PUBLIC_APP_URL=http://localhost/app
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
RUN pnpm --filter @meta-ad-studio/landing build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/landingwebsite/.next/standalone ./
COPY --from=builder /app/landingwebsite/.next/static ./landingwebsite/.next/static
COPY --from=builder /app/landingwebsite/public ./landingwebsite/public
EXPOSE 3001
ENV PORT=3001
ENV HOSTNAME=0.0.0.0
CMD ["node", "landingwebsite/server.js"]
