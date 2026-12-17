#!/bin/sh
set -eu
if [ "$(id -u)" = "0" ]; then
  env -u NODE_OPTIONS -u NODE_PATH node /usr/local/lib/tgbotpress/builtin-plugin-storage.mjs "$(id -u node)" "$(id -g node)"
  export HOME=/home/node
  exec gosu node "$@"
fi
exec "$@"
