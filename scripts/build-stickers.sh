#!/usr/bin/env bash
# Rebuilds what /stickers needs: the sticker art from art/states.py, and the Blood module that moves it.
# Needs uv, Blood 0.0.19 (https://github.com/anomalyco/blood) and wasm-ld, which Rust ships.
set -euo pipefail
cd "$(dirname "$0")/.."

uv run --quiet --with shapely==2.1.2 python scripts/build-stickers.py

blood=$(command -v blood || echo "$HOME/.blood/bin/blood")
if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null; then
	BLOOD_WASM_LD="$(rustc --print sysroot)/lib/rustlib/$(rustc -vV | sed -n 's/^host: //p')/bin/gcc-ld/wasm-ld"
	export BLOOD_WASM_LD
fi
out="$PWD/src/lib/data/stickers.wasm"
cd blood/stickers
"$blood" check
"$blood" test
"$blood" build stickers.wasm.root --target wasm32-unknown-unknown --emit cdylib -o "$out"
