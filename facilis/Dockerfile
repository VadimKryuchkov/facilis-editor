ARG BUILD_FROM=ghcr.io/home-assistant/base:3.24
FROM ${BUILD_FROM}

# git для истории версий /config
RUN apk add --no-cache git

COPY rootfs /

LABEL \
    org.opencontainers.image.title="Home Assistant App: Facilis Editor" \
    org.opencontainers.image.description="Lightweight file editor for Home Assistant" \
    org.opencontainers.image.source="https://github.com/VadimKryuchkov/facilis-editor" \
    org.opencontainers.image.licenses="MIT"
