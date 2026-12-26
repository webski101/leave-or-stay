# The shop: Quiet Bill sells, nginx stands in front, the wallet lives on the disk mounted at /data.
FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends nginx openssl tini ca-certificates && rm -rf /var/lib/apt/lists/*
# One fixed state of Quiet Bill. Another one only on purpose: a change may refuse bills that are already paid.
RUN npm install -g https://github.com/nobosslab/quietbill/archive/dff8b2841d69d80cf14e81b4164936b048daec2f.tar.gz && npm cache clean --force
WORKDIR /app
COPY --from=build /build/dist ./dist
COPY service ./service
RUN ln -s /app/service/stay-or-leave /app/service/backup /usr/local/bin/
ENV QUIETBILL_HOME=/data/quietbill PORT=10000
EXPOSE 10000
ENTRYPOINT ["tini", "-g", "--", "/app/service/start"]
