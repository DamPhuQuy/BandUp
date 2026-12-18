#!/bin/sh
set -eu
mkdir -p /data
# Existing volumes may belong to the previous runtime's user.
if [ "$(stat -c '%u:%g' /data)" != "$(id -u studywell):$(id -g studywell)" ]; then
    chown -R studywell:studywell /data
fi
exec su-exec studywell "$@"
