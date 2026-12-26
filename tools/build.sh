#!/usr/bin/env bash
# Сборка бинарников и укладка в папку аддона. Запускать в CT 116 (sandbox) или локально с Rust.
# Две архитектуры: amd64 (musl, host) и aarch64 (musl, кросс через aarch64-linux-gnu-gcc).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"

cargo build --release --target x86_64-unknown-linux-musl
install -D -m 0755 target/x86_64-unknown-linux-musl/release/facilis facilis/rootfs/usr/bin/facilis-amd64

if command -v aarch64-linux-gnu-gcc >/dev/null && grep -qx aarch64-unknown-linux-musl <<< "$(rustup target list --installed)"; then
  CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER=aarch64-linux-gnu-gcc \
    cargo build --release --target aarch64-unknown-linux-musl
  install -D -m 0755 target/aarch64-unknown-linux-musl/release/facilis facilis/rootfs/usr/bin/facilis-aarch64
  echo "built: facilis-amd64 + facilis-aarch64"
else
  echo "built: facilis-amd64 only (no aarch64 cross toolchain)" >&2
fi
