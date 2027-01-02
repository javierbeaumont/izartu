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

# End-to-end smoke test against a running instance, with curl only: what no in-process test can show. The home page is
# up, a login carries its session cookie across requests, an encoded slash in a tag URL reaches the app, and the web
# server serves the style sheet as CSS with nosniff, but neither private/config.php nor VERSION. Needs an existing user,
# and only logs in.
#
#     BASE_URL=http://localhost:8080 SMOKE_EMAIL=... SMOKE_PASSWORD=... SMOKE_USERNAME=... tests/E2E/smoke.sh

set -e

BASE_URL="${BASE_URL:-http://localhost:8080}"
BASE_URL="${BASE_URL%/}"
SMOKE_EMAIL="${SMOKE_EMAIL:?set SMOKE_EMAIL to the email of an existing user}"
SMOKE_PASSWORD="${SMOKE_PASSWORD:?set SMOKE_PASSWORD to the password of that user}"
SMOKE_USERNAME="${SMOKE_USERNAME:?set SMOKE_USERNAME to the username of that user}"

JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT

fail() {
    echo "SMOKE FAIL: $1" >&2
    exit 1
}

request() {
    curl -sSf --max-time 10 "$@"
}

csrf() {
    request -b "$JAR" -c "$JAR" "$1" | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -n1
}

echo "1/6 home is up"

# The app may be starting. curl's --retry would wait the minute the app's 503 asks for.
DEADLINE=$(($(date +%s) + 60))
until code="$(request -o /dev/null -w '%{http_code}' "$BASE_URL/")" && [ "$code" = "200" ]; do
    [ "$(date +%s)" -lt "$DEADLINE" ] || fail "home returned $code"
    sleep 2
done

echo "2/6 log in"

TOKEN="$(csrf "$BASE_URL/login")"
[ -n "$TOKEN" ] || fail "no CSRF token on /login"

# The password through stdin: ps shows curl's arguments.
LOCATION="$(printf '%s' "$SMOKE_PASSWORD" | request -b "$JAR" -c "$JAR" -o /dev/null -w '%{redirect_url}' \
    --data-urlencode "csrf=$TOKEN" --data-urlencode "email=$SMOKE_EMAIL" --data-urlencode password@- \
    "$BASE_URL/login")" \
    || fail "the login request failed"
case "$LOCATION" in
    */user/"$SMOKE_USERNAME") ;;
    *) fail "login did not land on /user/$SMOKE_USERNAME (got '$LOCATION')" ;;
esac

echo "3/6 the session stays logged in"

request -b "$JAR" -c "$JAR" "$BASE_URL/user/$SMOKE_USERNAME?add" | grep 'name="title"' \
    || fail "no add form on /user/$SMOKE_USERNAME?add: the session did not survive the login"

echo "4/6 an encoded slash in a tag URL reaches the app"

# Regression: Apache refuses %2F in a path unless AllowEncodedSlashes allows it, so a tag with a slash linked to a 404.
request -o /dev/null "$BASE_URL/tag/ci%2Fcd" || fail "/tag/ci%2Fcd did not reach the app"

echo "5/6 private/config.php and VERSION are not served"

for path in private/config.php VERSION; do
    code="$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$BASE_URL/$path")" || fail "/$path does not answer"
    case "$code" in
        403 | 404) ;;
        *) fail "/$path returned $code" ;;
    esac
done

echo "6/6 the style sheet is served as CSS, with nosniff"

TYPE="$(request -o /dev/null -w '%{content_type}' "$BASE_URL/style/main.css")" || fail "/style/main.css is not served"
case "$TYPE" in
    text/css*) ;;
    *) fail "/style/main.css is served as '$TYPE'" ;;
esac

request -o /dev/null -D - "$BASE_URL/style/main.css" | grep -i '^x-content-type-options: nosniff' \
    || fail "/style/main.css is served without X-Content-Type-Options: nosniff"

echo "SMOKE OK"
