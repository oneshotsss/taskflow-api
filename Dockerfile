# Production image. The SAME image runs on staging and prod; migrations run
# inside it on container start (src/index.js), so a migration that succeeded on
# staging runs the same code against prod. CI never connects to those databases.

# 1. Compile the TypeScript store library (needs devDependencies: typescript).
FROM node:24.24.0-alpine3.25 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/task-store/package.json packages/task-store/
# --ignore-scripts: skip the `prepare` (husky) hook, there is no .git here.
RUN npm ci --ignore-scripts
COPY packages/task-store packages/task-store
RUN npm run build -w @taskflow/task-store

# 2. Production dependencies only. The workspace package is a symlink
#    node_modules/@taskflow/task-store -> packages/task-store (kept by COPY).
FROM node:24.24.0-alpine3.25 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/task-store/package.json packages/task-store/
RUN npm ci --omit=dev --ignore-scripts

FROM node:24.24.0-alpine3.25
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/task-store/package.json ./packages/task-store/
COPY --from=build /app/packages/task-store/dist ./packages/task-store/dist
COPY src ./src
COPY migrations ./migrations
# Commit SHA for GET /version. CI passes it with --build-arg; on Render it is
# empty and RENDER_GIT_COMMIT is used instead (src/version.js).
ARG GIT_SHA=""
ENV GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/ready" > /dev/null || exit 1
CMD ["node", "src/index.js"]
