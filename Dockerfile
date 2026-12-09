# Stage 1: Build Frontend & Backend TypeScript
FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json* ./
COPY server ./server
COPY client ./client

RUN npm run build

# Stage 2: Minimal Production Runtime for Google Cloud Run
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

USER node
EXPOSE 8080

CMD ["node", "server/dist/index.js"]

