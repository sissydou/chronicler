# Chronicler — web + API proxy in a single image.
#
# Multi-stage: build frontend with Vite, then ship a slim runtime with Node
# and the built assets + the tiny proxy server.
#
# Node only ever runs on the machine doing the build ($BUILDPLATFORM). Under
# emulation (the arm64 image on an amd64 runner) npm crashes with a
# segmentation fault, exit code 139.

ARG NODE_IMAGE=node:22-alpine

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --include=dev
COPY tsconfig.json tsconfig.node.json vite.config.ts index.html ./
COPY src ./src
COPY public ./public
COPY server ./server
COPY scripts/build-server.mjs ./scripts/build-server.mjs
RUN npm run build

# What the server needs at run time, fetched for the image's own processor.
# esbuild's install script only checks the program for the machine it runs on,
# which may be a different one, so scripts are skipped.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS deps
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --ignore-scripts --cpu="$(echo "$TARGETARCH" | sed 's/^amd64$/x64/')"

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
ENV CHRONICLER_PORT=3001
ENV CHRONICLER_BIND=0.0.0.0
ENV CHRONICLER_YANTRIKDB_URL=http://yantrikdb:8420/mcp
ENV CHRONICLER_DATA_DIR=/data/store
WORKDIR /app
# git is required for the Grimoire install endpoint (clones plugin
# repos into the volume-mounted plugins directory).
RUN apk add --no-cache git
COPY package.json package-lock.json* ./
COPY --from=deps /app/node_modules ./node_modules
COPY server ./server
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server

RUN mkdir -p /data/store
EXPOSE 3001
CMD ["node", "server/index.mjs"]
