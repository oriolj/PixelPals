#!/usr/bin/env bash
# A page of this folder (mirror, playground), full screen. More options go to play.mjs
# (--windowed, --query "lanes=3", --quit-after-seconds=600).
# The fake-ui flag only answers "yes" to the browser's camera question; the camera is the real one.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export COUCH_GAMES_DIR=$here
export COUCH_GAMES_CHROMIUM_ARGS="--use-fake-ui-for-media-stream ${COUCH_GAMES_CHROMIUM_ARGS:-}"
exec node "$here/../host/play.mjs" "$@"
