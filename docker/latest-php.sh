#!/bin/sh
#  izartu: web bookmark manager based on tags
#
#  Copyright (C) 2011-2026 Javier Beaumont <noreply@javier.beaumont.eus>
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

# Prints the PHP of the image published as latest on GHCR, as the build args PHP_SOURCE_VERSION and PHP_SHA256: the
# image's builds outside a publication take the published PHP. Every platform has to name the same.

set -eu

IMAGE=ghcr.io/javierbeaumont/izartu:latest

label() { # NAME: the template of the label org.izartu.php.NAME
    printf '{{index .Config.Labels "org.izartu.php.%s"}}' "$1"
}

# One line per platform: its PHP's version and sha256.
inspected="$(docker buildx imagetools inspect "$IMAGE" \
    --format "{{range .Image}}$(label version) $(label sha256){{println}}{{end}}")"
labels="$(printf '%s\n' "$inspected" | sort -u)"

if [ "$(printf '%s\n' "$labels" | wc -l)" -ne 1 ]; then
    echo "$IMAGE: its platforms name different PHPs: $(printf '%s' "$labels" | tr '\n' ',')" >&2
    exit 1
fi

VERSION="${labels% *}"
SHA256="${labels#* }"

# Published before its sha256 label.
if [ -z "$SHA256" ] && [ "$VERSION" = 8.5.12 ]; then
    SHA256=08bc2eba2a588654ade1357174aa646b761556c862dda0678345ee29ed481209
fi

if ! printf '%s\n' "$VERSION" | grep -Eqx '[0-9]+\.[0-9]+\.[0-9]+'; then
    echo "$IMAGE: no PHP version in its label org.izartu.php.version: '$VERSION'" >&2
    exit 1
fi
if ! printf '%s\n' "$SHA256" | grep -Eqx '[0-9a-f]{64}'; then
    echo "$IMAGE: no sha256 in its label org.izartu.php.sha256: '$SHA256'" >&2
    exit 1
fi

echo "PHP_SOURCE_VERSION=$VERSION"
echo "PHP_SHA256=$SHA256"
