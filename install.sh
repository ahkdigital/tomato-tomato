#!/usr/bin/env bash
set -euo pipefail

UUID="tomato-tomato@ahkdigital.github.io"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"

echo "=== 1. Compiling GSettings schema ==="
glib-compile-schemas --strict "${SRC_DIR}/schemas"

echo "=== 2. Installing ${UUID} to ${DEST_DIR} ==="
mkdir -p "${DEST_DIR}"
rm -rf "${DEST_DIR}/lib" "${DEST_DIR}/icons" "${DEST_DIR}/sounds" "${DEST_DIR}/schemas"

cp "${SRC_DIR}/metadata.json" "${SRC_DIR}/extension.js" "${SRC_DIR}/prefs.js" "${SRC_DIR}/stylesheet.css" "${DEST_DIR}/"
cp -r "${SRC_DIR}/lib" "${SRC_DIR}/icons" "${SRC_DIR}/sounds" "${SRC_DIR}/schemas" "${DEST_DIR}/"

echo "=== 3. Done ==="
echo "Installed to: ${DEST_DIR}"
echo "Enable with:  gnome-extensions enable ${UUID}"
echo "Preferences:  gnome-extensions prefs ${UUID}"
