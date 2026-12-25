#!/usr/bin/env bash
# Сборка бинарника и укладка в папку аддона. Запускать в CT 116 (sandbox) или локально с Rust.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
cargo build --release
install -D -m 0755 target/release/facilis facilis/rootfs/usr/bin/facilis
echo "built: facilis/rootfs/usr/bin/facilis"
