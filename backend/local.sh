#!/bin/sh
set -eu
umask 077

local_root="${XDG_DATA_HOME:-$HOME/.local/share}/kp-books"
if [ -x "$local_root/node-v22.24.0-linux-x64/bin/node" ]; then
  PATH="$local_root/node-v22.24.0-linux-x64/bin:$PATH"
  export PATH
fi

export NODE_ENV=development
export HOST=127.0.0.1
export PORT="${PORT:-4175}"
export KP_BOOKS_DATA_DIR="${KP_BOOKS_DATA_DIR:-$local_root/data}"
export KP_ADMIN_CONFIG_FILE="${KP_ADMIN_CONFIG_FILE:-$local_root/admin/admins.json}"
export KP_LOCAL_MAIL_OUTBOX="${KP_LOCAL_MAIL_OUTBOX:-1}"
unset KP_PUBLIC_ORIGIN KP_TRUSTED_PROXY_IP

if [ ! -f "$KP_BOOKS_DATA_DIR/admin.json" ]; then
  echo 'The private catalog is missing. Restore a verified backup or initialize an empty data directory.' >&2
  exit 1
fi

cd "$(dirname "$0")/.."
local_sso_dir="$(dirname "$PWD")/KP Control/data/local-sso"
if [ -f "$local_sso_dir/owners.json" ]; then
  export KP_LOCAL_SSO_DIR="${KP_LOCAL_SSO_DIR:-$local_sso_dir}"
fi
exec 9<>"$KP_BOOKS_DATA_DIR/.kp-books.lock"
flock --exclusive --nonblock --conflict-exit-code 75 9
exec node server.js
