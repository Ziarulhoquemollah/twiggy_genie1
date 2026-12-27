FROM node:22-alpine AS base
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY apps/web/package.json ./apps/web/
RUN npm install --workspace=@twiggy/web
COPY apps/web ./apps/web
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_MCP_URL=http://localhost:4000/mcp
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_MCP_URL=$NEXT_PUBLIC_MCP_URL
RUN npm run build --workspace=@twiggy/web
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace=@twiggy/web"]
