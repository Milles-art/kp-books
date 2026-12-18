#!/bin/sh
set -eu
umask 077

: "${KP_BOOKS_DATA_DIR:?Set KP_BOOKS_DATA_DIR to your persistent data directory}"
case "$KP_BOOKS_DATA_DIR" in
  /*) ;;
  *) echo 'KP_BOOKS_DATA_DIR must be an absolute path.' >&2; exit 1 ;;
esac

export NODE_ENV=production
cd "$(dirname "$0")/.."
exec 9<>"$KP_BOOKS_DATA_DIR/.kp-books.lock"
flock --exclusive --nonblock --conflict-exit-code 75 9
exec node server.js
