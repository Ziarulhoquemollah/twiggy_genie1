FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/genie-agent/package.json ./apps/genie-agent/
COPY apps/api/package.json ./apps/api/
COPY prisma ./prisma/

# Install root + required workspace deps (includes prisma, tsx, typescript)
# Skip embedded-postgres binary download on Linux container (uses external PostgreSQL DATABASE_URL)
RUN npm install --include=dev --workspace=@twiggy/shared --workspace=@twiggy/genie-agent --workspace=@twiggy/api --include-workspace-root --ignore-scripts

COPY packages/shared ./packages/shared
COPY apps/genie-agent ./apps/genie-agent
COPY apps/api ./apps/api
COPY data ./data
COPY scripts ./scripts

RUN npx prisma generate
RUN npm run build --workspace=@twiggy/shared && npm run build --workspace=@twiggy/genie-agent && npm run build --workspace=@twiggy/api

ENV PORT=4000
EXPOSE 4000
CMD ["sh", "-c", "npx prisma db push --skip-generate && npm run db:seed && node apps/api/dist/index.js"]
