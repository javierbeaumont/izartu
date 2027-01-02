<?php

//  izartu: web bookmark manager based on tags
//
//  Copyright (C) 2011-2027 Javier Beaumont <noreply@javier.beaumont.eus>
//
//  This file is part of izartu.
//
//  izartu is free software: you can redistribute it and/or modify
//  it under the terms of the GNU Affero General Public License as
//  published by the Free Software Foundation, either version 3 of the
//  License, or (at your option) any later version.
//
//  izartu is distributed in the hope that it will be useful,
//  but WITHOUT ANY WARRANTY; without even the implied warranty of
//  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
//  GNU Affero General Public License for more details.
//
//  You should have received a copy of the GNU Affero General Public License
//  along with izartu. If not, see <https://www.gnu.org/licenses/>.

/**
 * Site configuration: the catalogue of settings and their defaults. Every one
 * can be overridden through an environment variable of the same name, so a
 * deployment never needs to edit this (tracked) file. Fixed wiring lives in
 * `bootstrap.php`.
 */

/**
 * Base URL path of the install ('' at a domain root, '/sub' in a sub-directory).
 * Detected from the request by default; set it when a reverse proxy serves the
 * app under a path the request does not carry.
 */
define('BASE', env('BASE', basePath()));

/** The running version, shown in the footer and linked to its source; read from the tree when unset. */
define('VERSION', env('VERSION', Version::running()));

/** Database host ('localhost' by default). */
define('DB_HOST', env('DB_HOST', 'localhost'));
/** Database name ('izartu' by default). */
define('DB_NAME', env('DB_NAME', 'izartu'));
/** Database password (required, no default). */
define('DB_PASS', env('DB_PASS'));
/** Database port (3306 by default). */
define('DB_PORT', (int) env('DB_PORT', '3306'));
/** CA file to verify the server's certificate against (unset by default: the CAs the system trusts). */
define('DB_SSL_CA_FILE', env('DB_SSL_CA_FILE'));
/**
 * Encrypt the connection over TCP; a Unix socket, `localhost` included, never is. On by default; `0`/`false`/`off`/`no`
 * turn it off, any other value on.
 */
define('DB_SSL_ENABLED', filter_var(
    env('DB_SSL_ENABLED', '1'),
    FILTER_VALIDATE_BOOL,
    FILTER_NULL_ON_FAILURE,
) !== false);
/**
 * Verify the server's certificate, name included. On by default with `DB_SSL_CA_FILE`, off without it;
 * `0`/`false`/`off`/`no` turn it off, any other value on.
 */
define('DB_SSL_VERIFY_CERT', filter_var(
    env('DB_SSL_VERIFY_CERT', DB_SSL_CA_FILE === '' ? '0' : '1'),
    FILTER_VALIDATE_BOOL,
    FILTER_NULL_ON_FAILURE,
) !== false);
/** Database user (required, no default). */
define('DB_USER', env('DB_USER'));

/** Most-used tags shown in the tag cloud. */
define('CLOUD_SIZE', max(1, (int) env('CLOUD_SIZE', '50')));

/** Bookmarks per page on the feed. */
define('PAGE_SIZE', max(1, (int) env('PAGE_SIZE', '10')));

/** Days a session lasts without use, 400 at most: Chrome keeps no cookie longer. */
define('SESSION_DAYS', min(400, max(1, (int) env('SESSION_DAYS', '14'))));

/** Tags per page on the tag index (`/tags`). */
define('TAGS_PAGE_SIZE', max(1, (int) env('TAGS_PAGE_SIZE', '100')));

/**
 * Timezone of the dates shown, such as 'Europe/Madrid' (PHP's `date.timezone` by default; UTC when that is unset). A
 * name PHP does not know stops the app.
 */
define('TIMEZONE', env('TIMEZONE', date_default_timezone_get()));

/**
 * Debug mode (off by default; `1`/`true`/`on`/`yes` enable it): PHP's errors and the cause of a failed request on the
 * page, with its calls' arguments (passwords hidden), the Server-Timing header and the query panel.
 */
define('DEBUG', filter_var(env('DEBUG'), FILTER_VALIDATE_BOOL));
