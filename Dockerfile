FROM node:24-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git ffmpeg webp python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV TZ=Asia/Kolkata AUTO_UPDATE=false
COPY package.json yarn.lock ./
RUN --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    yarn install --frozen-lockfile --non-interactive
COPY . .
RUN mkdir -p temp && npm run build
CMD ["npm", "start"]
