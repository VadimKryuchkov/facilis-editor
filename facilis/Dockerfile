ARG BUILD_FROM=ghcr.io/home-assistant/base:3.24
FROM ${BUILD_FROM}

# git for the version history of the configuration folder
RUN apk add --no-cache git

COPY rootfs /

# The binary for this architecture, built by CI (or tools/build.sh for a local build)
ARG BUILD_ARCH=amd64
RUN cp "/usr/bin/facilis-${BUILD_ARCH}" /usr/bin/facilis \
    && chmod 0755 /usr/bin/facilis \
    && rm -f /usr/bin/facilis-*

LABEL \
    org.opencontainers.image.title="Home Assistant App: Facilis Editor" \
    org.opencontainers.image.description="Lightweight file editor for Home Assistant" \
    org.opencontainers.image.source="https://github.com/VadimKryuchkov/facilis-editor" \
    org.opencontainers.image.licenses="MIT"
