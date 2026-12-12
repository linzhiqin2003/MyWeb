#!/bin/sh
set -eu
cd "$(dirname "$0")"
exec /opt/homebrew/bin/blender --background --factory-startup --python-exit-code 1 --python build_assets.py -- "$@"
