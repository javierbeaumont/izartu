# <img src="public/image/star-light.svg" alt="" width="22" height="22"> izartu

![Dependencies: 0][b-deps] [![Tests][b-tests]][w-tests] [![OpenSSF Scorecard][b-scorecard]][scorecard] [![Latest
release][b-rel]][rel] [![License: AGPLv3][b-lic]][lic]

izartu is a lightweight, self-hosted web bookmark manager based on tags: your bookmarks are private by default, and
making one public shares it on your instance's feed.

[Website](https://izartu.org) · [Atom feed](https://izartu.org/atom.xml)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/app-desktop-light.webp">
  <img src="docs/app-desktop-dark.webp" alt="The izartu feed on a laptop, a user logged in: the latest bookmarks with
    their tags, one of them private, and the tag cloud beside them.">
</picture>

<details>
  <summary>In the other theme</summary>
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/app-desktop-dark.webp">
    <img src="docs/app-desktop-light.webp" alt="The same feed in the other theme.">
  </picture>
</details>

<p>
  <img src="docs/app-phone-dark.webp" width="49%" alt="The same feed on a phone, in the dark theme: the tag cloud first,
    then the latest bookmarks.">
  <img src="docs/app-phone-light.webp" width="49%" alt="And in the light theme.">
</p>

## Features

* **Personal first, social second.** Every bookmark is private (only you) or public (anyone on your instance); the
  public feed, the tag pages and the tag cloud emerge from personal use.
* **Self-contained.** No framework to upgrade, no build step, nothing to `npm install`: a production install is these
  files, PHP and MySQL.
* **Yours.** Self-hosted and AGPL-licensed: your bookmarks live on your server, and so does the public layer, scoped to
  your instance.
* A public feed anyone can browse, last changed first and paginated; each bookmark shows who added it and when it was
  added or last edited, with the exact dates on hover.
* Filters by tags (`/tag/php,docs` lists the bookmarks carrying both) and by user (`/user/USERNAME`); the tag cloud
  describes the list on screen, and its links narrow it.
* A tag index (`/tags`), paginated and searchable, scoped to the list it was opened from; the search ignores accents and
  case.
* Bookmarks added, edited and deleted inline, in the list itself; your own page (`/user/me`) lists all of yours, public
  and private.
* Tags typed comma-separated and normalised: spaces trimmed and collapsed, lower-cased, duplicates dropped. Accents
  count: `café` and `cafe` are two tags.
* Dark and light themes, following the system, and a layout for narrow screens, where the tags come first.
* Runs at a domain root or in a sub-directory, detected from the request.
* Hardened sessions (HttpOnly, SameSite, Secure on HTTPS), CSRF-protected forms and escaped output.

## Status

izartu has published [releases](https://github.com/javierbeaumont/izartu/releases) since v0.0.0, each with notes on what
changed. Until 1.0, a minor version (`0.1`) may change how izartu is installed or configured, and its notes say how to
upgrade; a patch (`0.0.1`) only fixes, so the Docker install takes it with `docker compose pull`.

## Known limitations

* Users are managed from the command line only ([Managing users](#managing-users)): there are scripts to add a user,
  change their password and delete them, but none to list the users or change a role. A role changed in the database
  takes effect at the user's next login: to apply it at once, delete their session files, `sess_<user id>-*` (in `/tmp`
  in the Docker image).
* No search over titles, links or descriptions: bookmarks are found by tag or by user.
* No import or export of bookmarks, no bookmarklet or browser extension, and no API: bookmarks are added in the web
  form.
* Requests to `/login` are not rate limited: limit them in front of the app, in the web server or a reverse proxy. Each
  GET without an open session also leaves a session file on the disk.
* No page can show izartu in a frame: its `Content-Security-Policy` forbids it (`frame-ancestors 'none'`).

## Requirements

izartu supports every PHP version with [security support](https://www.php.net/supported-versions.php) (8.3 to 8.6
today), PHP 8.2 until v0.1, and MySQL 8.4 or later. CI runs the tests on each of those PHP versions against MySQL 8.4
and 9.7, the two LTS lines.

### With Docker

* Docker with the Compose plugin, on amd64 or arm64.

The stack runs PHP 8.6 with nginx and MySQL 9.7; [Configuration](#configuration) says how to choose another MySQL.

### Without Docker

* PHP, with the `mbstring`, `openssl` and `pdo_mysql` extensions; `openssl` even for an unencrypted connection, since
  MySQL's default login method, `caching_sha2_password`, relies on it.
* MySQL.
* A web server that routes every request to [`public/index.php`](public/index.php): Apache with `mod_rewrite` and
  `mod_headers`, through the shipped [`.htaccess`](public/.htaccess), or nginx or Caddy with PHP-FPM
  ([Web servers](#web-servers)).

## Installation

### With Docker

1. Download the latest release's [`compose.yaml`](docker/compose.yaml) into a directory of its own:

   ```sh
   mkdir izartu
   cd izartu
   curl -fsSLO https://github.com/javierbeaumont/izartu/releases/latest/download/compose.yaml
   ```

2. Choose the database credentials in a `.env` beside it. `DB_USER` and `DB_PASS` are the app's MySQL account;
   `DB_ROOT_PASS` is the root password of the bundled MySQL, which izartu never reads:

   ```sh
   cat > .env <<'EOF'
   DB_USER=izartu
   DB_PASS=choose-a-password
   DB_ROOT_PASS=choose-another-password
   EOF
   ```

3. Start the stack. Every start applies the migrations the database lacks, so the first one builds the schema. It
   publishes the app on port 8080; `APP_PORT` in `.env` chooses another:

   ```sh
   docker compose up -d --wait
   ```

4. Create your first user, with the role `owner`:

   ```sh
   docker compose exec app php /var/www/izartu/private/cli/adduser.php
   ```

5. Open <http://localhost:8080>, or the port in `APP_PORT`, and log in at `/login`.

`compose.yaml` names the image `javierbeaumont/izartu`, on Docker Hub, with the tag of its release's minor version,
`X.Y`, so moving to a newer minor version is a deliberate [upgrade](#upgrading). GHCR has the same image,
`ghcr.io/javierbeaumont/izartu`, to use instead in `compose.yaml`'s `image:`.
[SECURITY.md](SECURITY.md#verifying-the-image) says how to check that the image and `compose.yaml` come from this
repository.

### Without Docker

1. Extract the archive of the [latest release](https://github.com/javierbeaumont/izartu/releases/latest),
   `izartu-X.Y.Z.tar.gz`, on the server. It holds only what runs, with its version stamped for the footer; a clone of
   the repository works too.

2. Create an empty MySQL database and an account with every privilege on it: the migrations create and alter its tables.

3. Set up the web server: `public/` as its document root, which leaves `private/` outside it, every request that is not
   a file routed to `public/index.php`, and the `DB_*` settings for PHP ([Configuration](#configuration)).
   [Web servers](#web-servers) has recipes for Apache, nginx and Caddy.

4. Build the schema. Like every script in [`private/cli/`](private/cli/), `migrate.php` reads the `DB_*` settings from
   its own environment:

   ```sh
   DB_USER=user_name DB_PASS=user_password php private/cli/migrate.php
   ```

5. Create the first user, with the role `owner`:

   ```sh
   php private/cli/adduser.php
   ```

6. Log in at `/login`.

## Web servers

Each recipe serves izartu at a domain root, then in a sub-directory, `/bookmarks`; the base path is detected from the
request.

### Apache

With mod_php, a minimal vhost:

```apache
<VirtualHost *:80>
  ServerName bookmarks.example.org
  DocumentRoot /var/www/izartu/public
  AllowEncodedSlashes NoDecode

  <Directory /var/www/izartu/public>
    AllowOverride All
    Require all granted
  </Directory>

  SetEnv DB_USER user_name
  SetEnv DB_PASS user_password
</VirtualHost>
```

`AllowEncodedSlashes NoDecode` goes in the vhost because `.htaccess` cannot set it: without it, a tag with a `/` in its
name links to a 404.

In a sub-directory, in the site's vhost:

```apache
AllowEncodedSlashes NoDecode
Alias /bookmarks /var/www/izartu/public

<Directory /var/www/izartu/public>
  AllowOverride All
  Require all granted
</Directory>

SetEnv DB_USER user_name
SetEnv DB_PASS user_password
```

A symlink to `public/` in the site's document root works too, with `Options FollowSymLinks` on that root and the
`<Directory>` block naming the symlink's path.

### nginx

With PHP-FPM, only `index.php` runs as PHP:

```nginx
server {
    listen 80;
    server_name bookmarks.example.org;
    root /var/www/izartu/public;

    location / {
        try_files $uri /index.php$is_args$args;
        add_header X-Content-Type-Options nosniff;
    }

    location = /index.php {
        include fastcgi.conf;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param DB_USER user_name;
        fastcgi_param DB_PASS user_password;
    }
}
```

`fastcgi_pass` names PHP-FPM's socket, whose name on Debian carries the PHP version.

In a sub-directory, in the site's `server` block, with `bookmarks` in its root a symlink to `public/`:

```nginx
location ^~ /bookmarks/ {
    try_files $uri /bookmarks/index.php$is_args$args;
    add_header X-Content-Type-Options nosniff;
}

location = /bookmarks/index.php {
    include fastcgi.conf;
    fastcgi_pass unix:/run/php/php8.4-fpm.sock;
    fastcgi_param DB_USER user_name;
    fastcgi_param DB_PASS user_password;
}
```

A `location` with its own `add_header` inherits none: repeat in it those of the `server` or `http` block.

### Caddy

With PHP-FPM:

<!-- editorconfig-checker-disable -->
```caddyfile
bookmarks.example.org {
	root * /var/www/izartu/public
	header ?X-Content-Type-Options nosniff
	php_fastcgi unix//run/php/php8.4-fpm.sock {
		env DB_USER user_name
		env DB_PASS user_password
	}
	file_server
}
```
<!-- editorconfig-checker-enable -->

Caddy 2.6, Debian's, drops the errors PHP-FPM sends it: give PHP a file in `error_log`
([Errors and logs](#errors-and-logs)).

In a sub-directory, in the site's block, with `bookmarks` in its root a symlink to `public/`:

<!-- editorconfig-checker-disable -->
```caddyfile
header /bookmarks/* ?X-Content-Type-Options nosniff
php_fastcgi /bookmarks/* unix//run/php/php8.4-fpm.sock {
	try_files {path} /bookmarks/index.php
	env DB_USER user_name
	env DB_PASS user_password
}
```
<!-- editorconfig-checker-enable -->

### Behind a proxy that terminates TLS

Over HTTPS, the session cookie is marked `Secure`. A web server that serves HTTPS itself tells PHP so with no setting;
behind a proxy that terminates TLS, it has to tell PHP from the proxy's `X-Forwarded-Proto`. Do it only when every
request comes through the proxy: otherwise a client could send that header itself, though it would only mark its own
cookie `Secure`. The Docker image does it already.

Apache, in the vhost:

```apache
SetEnvIf X-Forwarded-Proto "^https$" HTTPS=on
```

nginx, the `map` in the `http` block and the `fastcgi_param` after `include fastcgi.conf;`:

```nginx
map $http_x_forwarded_proto $forwarded_https {
    https on;
    default "";
}

fastcgi_param HTTPS $forwarded_https if_not_empty;
```

Caddy, in the site's block:

<!-- editorconfig-checker-disable -->
```caddyfile
map {header.X-Forwarded-Proto} {forwarded_https} {
	https on
	default ""
}

php_fastcgi unix//run/php/php8.4-fpm.sock {
	env HTTPS {forwarded_https}
}
```
<!-- editorconfig-checker-enable -->

## Upgrading

[Back up the database](#backups) first: migrations only go forward. [`migrate.php`](private/cli/migrate.php) applies, in
order, every migration the database lacks, and refuses a database it cannot continue from: one newer than the code, or
one it did not build. Until the migrations are applied, a page the old schema cannot serve answers 503, and PHP's error
log says to run `migrate.php`.

### With Docker

The tag `compose.yaml` names, `X.Y`, moves to each patch release and rebuild of that version:

```sh
docker compose pull          # the latest image under that tag
docker compose up -d --wait  # the app applies the new migrations on start
```

A newer minor version has its own `compose.yaml`: read its release's notes, download it over the old one as in
[Installation](#installation), and run the same two commands.

Sessions live in the app container, so recreating it, as a new image does, logs everyone out.

### Without Docker

1. Replace the files with the new release's, or `git pull` in a clone.

2. Apply the new migrations:

   ```sh
   php private/cli/migrate.php
   ```

## Backups

The database holds all of izartu's data, so a dump of it is a full backup. Take it as MySQL's `root`: a consistent dump
that does not lock the tables needs more privileges than the app's account has. `--set-gtid-purged=OFF` leaves out the
server's transaction ids, which a restore does not need.

### With Docker

```sh
docker compose exec -T db sh -c \
  'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump --single-transaction --set-gtid-purged=OFF -u root izartu' > izartu.sql
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root izartu' < izartu.sql   # restore
```

### Without Docker

```sh
mysqldump --single-transaction --set-gtid-purged=OFF -u root -p izartu > izartu.sql
mysql -u root -p izartu < izartu.sql   # restore
```

## Configuration

[`private/config.php`](private/config.php) reads every setting from an environment variable, so a deployment never edits
tracked files:

| Setting              | Default                             | What it sets                            |
|----------------------|-------------------------------------|-----------------------------------------|
| `DB_USER`            | required                            | The app's MySQL account                 |
| `DB_PASS`            | required                            | Its password                            |
| `DB_HOST`            | `localhost`                         | MySQL's host                            |
| `DB_PORT`            | `3306`                              | MySQL's port                            |
| `DB_NAME`            | `izartu`                            | The database                            |
| `DB_SSL_ENABLED`     | `1`                                 | Encryption of the connection to MySQL   |
| `DB_SSL_VERIFY_CERT` | `1` with `DB_SSL_CA_FILE`, else `0` | Verification of MySQL's certificate     |
| `DB_SSL_CA_FILE`     | unset: the CAs the system trusts    | The CA that signs MySQL's certificate   |
| `TIMEZONE`           | PHP's `date.timezone`, else UTC     | The time zone of the dates shown        |
| `PAGE_SIZE`          | `10`                                | Bookmarks per feed page                 |
| `TAGS_PAGE_SIZE`     | `100`                               | Tags per page of the tag index          |
| `CLOUD_SIZE`         | `50`                                | Tags in the cloud, the most used        |
| `SESSION_DAYS`       | `14`                                | Days a session lasts without use        |
| `BASE`               | detected from the request           | The base path: empty at a domain root   |
| `VERSION`            | read from the tree                  | The running source, named in the footer |
| `DEBUG`              | `0`                                 | Debug mode                              |

`DB_SSL_ENABLED` encrypts the connection to MySQL over TCP; `DB_SSL_ENABLED=0` turns it off, for a MySQL on the same
machine, where it only costs time, or one without TLS, which cannot be reached otherwise. A Unix socket, which
`DB_HOST=localhost` uses, is never encrypted: it does not leave the machine.

Out of the box, MySQL uses a certificate of its own, whose name never matches `DB_HOST`, so the server is not verified
by default. `DB_SSL_VERIFY_CERT=1` verifies it: its certificate must be signed by a CA the system trusts, such as a
public one, and issued for `DB_HOST`. `DB_SSL_CA_FILE` verifies it against a CA file instead, such as a provider's own
CA, and changes the default of `DB_SSL_VERIFY_CERT` to `1`. `DB_SSL_ENABLED=0` leaves the other two without effect, and
`DB_SSL_VERIFY_CERT=0` leaves `DB_SSL_CA_FILE`; [`migrate.php`](private/cli/migrate.php) warns of both.

`TIMEZONE` takes a name from [PHP's list](https://www.php.net/timezones), such as `Europe/Madrid`; a name PHP does not
know stops the app.

`SESSION_DAYS` goes from 1 to 400 and counts from the last visit, or from up to an hour before it. Without Docker, PHP's
session files may be deleted sooner. On Debian and its derivatives, a timer does it after the `session.gc_maxlifetime`
in `php.ini`, 24 minutes by default: raise it to `SESSION_DAYS` in seconds, `1209600` for 14. Any other PHP app that
keeps its sessions in the same directory does it after its own `session.gc_maxlifetime`.

`BASE` is `/bookmarks` for an install under that path; set it only behind a proxy that serves the app under a path the
request does not carry.

`VERSION` is what the footer names and links to as the running source. Unset, it comes from the tree: a release download
has it stamped in, and a clone reads it from its git metadata, even kept outside the tree
(`git clone --separate-git-dir`) as long as the web server can read it. Set it for a deploy that has neither; failing
all three, the footer links to the repository root.

`DEBUG=1` turns on debug mode: PHP's errors and the cause of a failed request on the page, with the arguments of its
function calls (passwords hidden), a `Server-Timing` response header with the request's metrics (PHP time, database time
and query count, peak memory), which the browser's devtools show in the network panel, and a collapsible panel at the
bottom of every page that times each query and flags the repeated ones. It shows errors to every visitor, so keep it off
on a public instance.

### With Docker

The settings go in `.env`, except `DB_HOST`, `DB_NAME`, `DB_PORT` and `DB_SSL_ENABLED`, which
[`compose.yaml`](docker/compose.yaml) sets for the bundled MySQL, unencrypted since it runs on the same machine. Two
more shape the stack:

* `APP_PORT`: the port the app is published on, `8080` by default.
* `MYSQL_VERSION`: `9.7` by default. Choose it before the first start: a database one MySQL version created may not
  start on an older one.

### Without Docker

The settings go in the web server's environment: `SetEnv` in Apache's vhost, `fastcgi_param` in nginx's, `env` in
Caddy's `php_fastcgi`, or `env[...]` in the PHP-FPM pool. The scripts in [`private/cli/`](private/cli/) read them from
their own environment.

## Managing users

Users are managed from the command line, with three scripts in [`private/cli/`](private/cli/). Login is by email; the
username is the public display name shown next to the user's bookmarks and in the URL of their page, `/user/USERNAME`.

### Add a user

[`adduser.php`](private/cli/adduser.php) asks for the email, the username, the password (twice, without showing it on a
terminal) and the role, and stores only the password's hash. The email must be valid and the username 3-32 characters
(letters, digits, `_` or `-`), neither of them another user's; `me` is reserved, since `/user/me` is the alias for your
own page. A password needs at least 8 characters.

The role sets whose bookmarks a user may edit and delete: `owner` and `admin` any public one, `user` only their own. No
one sees another user's private bookmarks. `owner` and `admin` differ only in that the only owner cannot be deleted. An
empty role gives `user`, so type `owner` for the first user.

With Docker:

```sh
docker compose exec app php /var/www/izartu/private/cli/adduser.php
```

Without Docker:

```sh
php private/cli/adduser.php
```

### Change a password

[`passwd.php`](private/cli/passwd.php) asks for the email and the new password, twice, without showing it on a terminal,
and ends every session the user has open, so a leaked password stops working at once.

With Docker:

```sh
docker compose exec app php /var/www/izartu/private/cli/passwd.php
```

Without Docker:

```sh
php private/cli/passwd.php
```

### Delete a user

[`deluser.php`](private/cli/deluser.php) deletes a user with their bookmarks and the tags only that user's bookmarks
have. It asks for the email, shows the username, the role and how many bookmarks go with them, and deletes only once the
email is typed again. It ends the user's open sessions too.

With Docker:

```sh
docker compose exec app php /var/www/izartu/private/cli/deluser.php
```

Without Docker:

```sh
php private/cli/deluser.php
```

### Running the scripts without Docker

Each script reads the `DB_*` settings from its own environment, like `migrate.php`. `passwd.php` and `deluser.php` end a
user's sessions by deleting the web server's session files, so the web server must use PHP's default session handler,
which keeps them in files, and the scripts must run with its `session.save_path` (`php -d session.save_path=...` when
the command line's differs) and as a user who can list and delete those files: root, or the web server's user where the
directory lets it list them (Debian's `/var/lib/php/sessions` does not). A `session.save_path` with levels, such as
`2;/path`, needs subdirectories named `-` too, as a logged-in session's id is `<user id>-<random>`.

## Errors and logs

A request that fails because the database is unreachable or behind the code answers 503 with `Retry-After`; any other
failure answers 500. The cause goes to PHP's error log, without the arguments of its function calls, which may be what a
user typed. Debug mode keeps them, except passwords, and shows the cause on the page too, unless the app fails to start
(a `TIMEZONE` PHP does not know): that page is empty.

### With Docker

PHP's log goes to the app container's output, mixed with nginx's access log; each of its entries starts with the date
and `UTC` in brackets.

```sh
docker compose logs app
```

### Without Docker

PHP's log is the file `error_log` names in `php.ini` or, when it names none, the web server's error log. Caddy 2.6,
Debian's, keeps no log of what PHP-FPM sends it: with it, name a file in `error_log`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): what fits the project, how to report a bug or send a change, and how to run the
tests and checks. Report a vulnerability privately, as [SECURITY.md](SECURITY.md) explains. Everyone taking part follows
the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

izartu is free software under the [GNU Affero General Public License](LICENSE), version 3 or any later version: if you
run a modified version as a network service, you must offer its source to the users who interact with it. The wordmark
is set in [Inter](https://rsms.me/inter/), by The Inter Project Authors, under the SIL Open Font License 1.1
([public/font/OFL.txt](public/font/OFL.txt)).

[b-deps]: https://img.shields.io/badge/Dependencies-0-brightgreen
[b-tests]: https://github.com/javierbeaumont/izartu/actions/workflows/tests.yml/badge.svg
[w-tests]: https://github.com/javierbeaumont/izartu/actions/workflows/tests.yml
[b-scorecard]: https://api.scorecard.dev/projects/github.com/javierbeaumont/izartu/badge
[scorecard]: https://scorecard.dev/viewer/?uri=github.com/javierbeaumont/izartu
[b-rel]: https://img.shields.io/github/v/release/javierbeaumont/izartu?label=Release
[rel]: https://github.com/javierbeaumont/izartu/releases/latest
[b-lic]: https://img.shields.io/badge/License-AGPLv3-blue
[lic]: https://github.com/javierbeaumont/izartu/blob/main/LICENSE
