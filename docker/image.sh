#!/bin/sh
#  izartu: web bookmark manager based on tags
#
#  Copyright (C) 2011-2027 Javier Beaumont <noreply@javier.beaumont.eus>
#
#  This file is part of izartu.
#
#  izartu is free software: you can redistribute it and/or modify
#  it under the terms of the GNU Affero General Public License as
#  published by the Free Software Foundation, either version 3 of the
#  License, or (at your option) any later version.
#
#  izartu is distributed in the hope that it will be useful,
#  but WITHOUT ANY WARRANTY; without even the implied warranty of
#  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
#  GNU Affero General Public License for more details.
#
#  You should have received a copy of the GNU Affero General Public License
#  along with izartu. If not, see <https://www.gnu.org/licenses/>.

# Builds the published image as IMAGE: the release archive of the tracked files, staged or not, with the working tree's
# packaging and the PHP of PHP_SOURCE_VERSION and PHP_SHA256. Without --cached, the system stage is built again for
# Alpine's newest packages.

set -eu

FRESH="--no-cache-filter system"
if [ "${1:-}" = --cached ]; then
    FRESH=
    shift
fi

if [ "$#" -ne 1 ] || [ -z "$1" ]; then
    echo "usage: $0 [--cached] IMAGE, e.g. izartu:candidate" >&2
    exit 2
fi

IMAGE="$1"

cd "$(dirname "$0")/.."

ARCHIVE=
SOURCE=
trap 'rm -rf ${ARCHIVE:+"$ARCHIVE"} ${SOURCE:+"$SOURCE"}' EXIT
trap 'exit 1' INT TERM

ARCHIVE="$(mktemp)"
SOURCE="$(mktemp -d)"

# `stash create` commits the tracked files without touching the tree or the stash, and prints nothing when nothing
# changed.
TREE="$(git stash create)"

# Through a file: in a pipeline, sh would miss git's failure. The image keeps the files' modes, which tar.umask and -p
# make the same for every builder.
git -c tar.umask=022 archive -o "$ARCHIVE" "${TREE:-HEAD}"
tar -xp -C "$SOURCE" -f "$ARCHIVE"

# shellcheck disable=SC2086 # FRESH is two words or none.
docker build --load --target release --build-context source="$SOURCE" --build-arg PHP_SHA256 \
    --build-arg PHP_SOURCE_VERSION $FRESH -t "$IMAGE" .
