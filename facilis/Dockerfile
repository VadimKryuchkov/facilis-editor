ARG BUILD_FROM=ghcr.io/home-assistant/base:3.24
FROM ${BUILD_FROM}

# git для истории версий /config
RUN apk add --no-cache git

COPY rootfs /

# Бинарник под архитектуру сборки (Supervisor передаёт BUILD_ARCH: amd64 или aarch64)
ARG BUILD_ARCH=amd64
RUN case "${BUILD_ARCH}" in \
      aarch64) cp /usr/bin/facilis-aarch64 /usr/bin/facilis ;; \
      *) cp /usr/bin/facilis-amd64 /usr/bin/facilis ;; \
    esac \
    && chmod 0755 /usr/bin/facilis \
    && rm -f /usr/bin/facilis-amd64 /usr/bin/facilis-aarch64

LABEL \
    org.opencontainers.image.title="Home Assistant App: Facilis Editor" \
    org.opencontainers.image.description="Lightweight file editor for Home Assistant" \
    org.opencontainers.image.source="https://github.com/VadimKryuchkov/facilis-editor" \
    org.opencontainers.image.licenses="MIT"
