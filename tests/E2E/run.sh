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

# The e2e tier: smoke.sh against a throwaway stack of the published image (IMAGE, or else one built from the tracked
# files as they are now), torn down whatever happens. Its own project name, credentials and volume, and no published
# port, keep it off the dev stack; the explicit -f and --env-file keep COMPOSE_FILE, local overrides and .env out.

set -e

cd "$(dirname "$0")/../.."

# Compose's default project name (the directory's) plus -e2e: one stack per clone, so two clones never share one.
PROJECT="$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-')-e2e"

export DB_USER=izartu DB_PASS=izartu-e2e DB_ROOT_PASS=izartu-e2e-root

# With characters that a form has to encode.
E2E_EMAIL=e2e+smoke@izartu.test
E2E_USERNAME=e2e
E2E_PASSWORD='e2e&pass+word%21'

compose() {
    docker compose -p "$PROJECT" --project-directory . --env-file /dev/null -f docker/compose.yaml \
        -f tests/E2E/docker-compose.yml "$@"
}

trap 'compose down -v' EXIT
trap 'exit 1' INT TERM

# A given IMAGE is pulled if it is not local; otherwise one is built on the cached system stage. Exported before the
# build: the trap's `compose down` reads it.
if [ -n "${IMAGE:-}" ]; then
    export IMAGE
else
    export IMAGE="$PROJECT-app"
    docker/image.sh --cached "$IMAGE"
fi

docker/dev-image.sh mysql
docker/dev-image.sh php

compose up -d --wait app

printf '%s\n' "$E2E_EMAIL" "$E2E_USERNAME" "$E2E_PASSWORD" "$E2E_PASSWORD" owner |
    compose exec -T app php /var/www/izartu/private/cli/adduser.php

# No TTY: pre-commit gives hooks no terminal on stdin, which older Compose versions do not detect.
compose run --rm -T -e BASE_URL=http://app:8080 -e SMOKE_EMAIL="$E2E_EMAIL" \
    -e SMOKE_USERNAME="$E2E_USERNAME" -e SMOKE_PASSWORD="$E2E_PASSWORD" smoke
