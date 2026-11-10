#!/bin/sh
set -eu

# The Python Alpine image and Node Alpine image can assign different UIDs to
# their service users. Normalize the mounted volume owner before dropping to
# the dedicated unprivileged runtime account. This preserves file contents.
mkdir -p /data
runtime_uid="$(id -u studywell)"
if [ "$(stat -c '%u' /data)" != "$runtime_uid" ]; then
  chown -R studywell:studywell /data
fi
exec su-exec studywell "$@"
