# Production image. The SAME image runs on staging and prod; migrations run
# inside it on container start (src/index.js), so a migration that succeeded on
# staging runs the same code against prod. CI never connects to those databases.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: skip the `prepare` (husky) hook, there is no .git here.
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY migrations ./migrations
COPY does-not-exist ./nowhere
# Commit SHA for GET /version. CI passes it with --build-arg; on Render it is
# empty and RENDER_GIT_COMMIT is used instead (src/version.js).
ARG GIT_SHA=""
ENV GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/ready" > /dev/null || exit 1
CMD ["node", "src/index.js"]
