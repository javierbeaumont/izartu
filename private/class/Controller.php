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
 * Route handlers for the front controller (index.php). Each handler deals with
 * one route and returns a `[template, variables]` pair to render, or redirects
 * and exits directly.
 */
class Controller
{
    /**
     * Route a request URI to its controller: the view template to render and its variables.
     *
     * The path is taken relative to the install's base path, so the app works at a domain root or in a sub-directory;
     * the query string stays in `$_GET`.
     *
     * Routes:
     * - `/`          Home: public bookmark feed + tag cloud.
     * - `/tag/NAMES` The feed filtered by tags, comma-separated (`/tag/php,docs` lists bookmarks carrying both). The
     *                sidebar cloud shows the tags of the listed bookmarks; its links add to the filter.
     * - `/tags`      Tag index: every visible tag with its count, paginated; `?q=TERM` narrows it to the matching tags.
     * - `/user/NAME` The feed filtered by one user (your own page shows your private bookmarks too when logged in).
     *                `/user/me` is a reserved alias for the logged-in user's own page.
     * - `/login`     Login form (GET) + handler (POST).
     * - `/logout`    Destroy the session, redirect home (POST action).
     * - `/add`       Create bookmark (POST action). Login required.
     * - `/edit/ID`   Save bookmark (POST action). Owner/admin only.
     * - `/delete/ID` Delete bookmark (POST action). Owner/admin only.
     *
     * Editing is inline: on any list, `?edit=ID` renders that row as an in-place form and `?add` renders an empty one
     * on top (a GET to `/add` or `/edit/ID` redirects to the user's own page with that state). The forms POST to the
     * action routes above and return to the list they were on.
     *
     * Any unmatched path renders the 404 view.
     *
     * @param string $uri The request URI, as `$_SERVER['REQUEST_URI']` holds it.
     * @param string $base The install's base path: '' at a domain root, '/sub' in a sub-directory (`BASE`).
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     * @throws Redirect When the route redirects.
     */
    public static function dispatch(string $uri, string $base = BASE): array
    {
        $path = parse_url($uri, PHP_URL_PATH);
        // parse_url() fails on a path such as `/tag/php:8`, whose end it reads as a port.
        $path = $path === false ? explode('?', $uri, 2)[0] : $path ?? '/';

        if ($base !== '' && ($path === $base || str_starts_with($path, $base . '/'))) {
            $path = substr($path, strlen($base));
        }

        $path = trim($path, '/');
        $segments = $path === '' ? [] : explode('/', $path);

        return match ($segments[0] ?? '') {
            ''       => self::home(),
            'tag'    => self::tag($segments[1] ?? ''),
            'tags'   => self::tags(),
            'user'   => self::user($segments[1] ?? ''),
            'login'  => self::login(),
            'logout' => self::logout(),
            'add'    => self::add(),
            'edit'   => self::edit($segments[1] ?? ''),
            'delete' => self::delete($segments[1] ?? ''),
            default  => self::notFound(),
        };
    }

    /**
     * Home page: one page of the bookmark feed (`?page=N`) and the tag cloud.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function home(): array
    {
        return self::feed(self::page(), [], null, '');
    }

    /**
     * Tag page: the feed filtered by tag names (`/tag/NAME` or
     * `/tag/NAME,NAME,...`, comma-separated: bookmarks carrying ALL of them),
     * paginated.
     *
     * An unknown tag renders an empty page rather than a 404, so the response
     * does not reveal whether a (possibly private) tag exists.
     *
     * @param string $segment Tag name(s) from the URL (second path segment, encoded).
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function tag(string $segment): array
    {
        $names = self::tagNames(rawurldecode($segment));
        if (!$names) {
            return self::notFound();
        }

        // One canonical URL per tag set: redirect any other spelling to it.
        if (rawurldecode($segment) !== implode(',', $names)) {
            $query = $_SERVER['QUERY_STRING'] ?? '';
            $query = is_string($query) ? $query : '';
            self::redirect(BASE . '/' . self::tagRoute($names) . ($query !== '' ? '?' . $query : ''));
        }

        return self::feed(self::page(), $names, null, self::tagRoute($names));
    }

    /**
     * Parse a comma-separated tag list into the canonical tag-name set: the names as Bookmark::parseTags() saves them,
     * sorted.
     *
     * @param string $list The comma-separated tag names (already decoded).
     * @return list<string> The tag names; empty if none survive.
     */
    private static function tagNames(string $list): array
    {
        $names = Bookmark::parseTags($list);
        sort($names);

        return $names;
    }

    /**
     * The list route for a set of tag names (`tag/NAME,NAME`).
     *
     * @param list<string> $names The tag names.
     */
    private static function tagRoute(array $names): string
    {
        return 'tag/' . implode(',', array_map('rawurlencode', $names));
    }

    /**
     * User page: the feed filtered by one username (`/user/USERNAME`), paginated.
     *
     * `/user/me` is a reserved alias (see `User::RESERVED`) that redirects to
     * the logged-in user's own page. An unknown username renders an empty
     * page rather than a 404, so the response does not reveal whether an
     * account exists.
     *
     * @param string $name Username from the URL (second path segment, encoded).
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function user(string $name): array
    {
        $name = rawurldecode($name);
        if ($name === '') {
            return self::notFound();
        }

        if ($name === 'me') {
            Auth::guard();
            self::redirect(BASE . '/' . self::ownPage());
        }

        return self::feed(self::page(), [], $name, 'user/' . rawurlencode($name));
    }

    /**
     * Tag index page (`/tags`): every visible tag with its count, paginated
     * and alphabetical; `?q=TERM` narrows it to the matching tags. The list
     * context travels along (`?tag=NAMES` and/or `?user=NAME`), scoping the
     * index/search to that list, exactly like the cloud.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function tags(): array
    {
        $term = trim(Input::query('q'));
        $tagNames = self::tagNames(Input::query('tag'));
        $userName = trim(Input::query('user'));

        $query = http_build_query(array_filter([
            'q' => $term,
            'tag' => implode(',', $tagNames),
            'user' => $userName,
        ], static fn(string $value): bool => $value !== ''));

        return ['tags', [
            'term' => $term,
            'tagNames' => $tagNames,
            'userName' => $userName === '' ? null : $userName,
            'page' => self::page(),
            'route' => 'tags' . ($query !== '' ? '?' . $query : ''),
        ]];
    }

    /**
     * The variables every list view shares. Inline form state comes from the
     * query string: `?edit=ID` renders that row as an in-place edit form (the
     * template still gates it with `Auth::canManage`) and `?add` renders an
     * empty form on top of the list. Both are view states of the list, so they
     * live in the query string; mutations POST to the `/add`, `/edit/ID` and
     * `/delete/ID` action routes.
     *
     * @param int $page 1-based page number.
     * @param list<string> $tagNames Tag names the list is filtered by; empty for none.
     * @param string|null $userName Username the list is filtered by, or null.
     * @param string $route The list's route (pagination and form links).
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    private static function feed(
        int $page,
        array $tagNames,
        ?string $userName,
        string $route,
    ): array {
        return ['home', [
            'page' => $page,
            'tagNames' => $tagNames,
            'userName' => $userName,
            'mine' => $userName !== null && $userName === (Auth::user()['username'] ?? null),
            'route' => $route,
            'editId' => Auth::check() ? (int) Input::query('edit') : 0,
            'adding' => Auth::check() && Input::has('add'),
        ]];
    }

    /**
     * The requested list page number (`?page=N`, 1-based).
     */
    private static function page(): int
    {
        return max(1, (int) Input::query('page'));
    }

    /**
     * Login: show the form (GET) or process it (POST).
     *
     * On a valid POST (CSRF token plus credentials) the user is logged in and redirected to their own page. A POST
     * without a session is redirected to the form. Otherwise the form is shown, with the reason in `error` after a
     * failed attempt.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function login(): array
    {
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            // The browser sends no cookie with another site's form: a session opened now would replace the user's own.
            if (session_status() !== PHP_SESSION_ACTIVE) {
                self::redirect(BASE . '/login?expired');
            }

            if (!Auth::csrfCheck(Input::post('csrf'))) {
                return ['login', ['error' => 'The session expired; please try again.']];
            }

            $email = trim(Input::post('email'));

            if (filter_var($email, FILTER_VALIDATE_EMAIL) && Auth::attempt($email, Input::post('password'))) {
                self::redirect(BASE . '/' . self::ownPage());
            }

            return ['login', ['error' => 'Wrong email or password.']];
        }

        return ['login', Input::has('expired') ? ['error' => 'The session expired; please try again.'] : []];
    }

    /**
     * Logout (POST action): destroy the session and redirect to the home page. No other site can log the user out: with
     * a wrong CSRF token they stay logged in and a message on the home page says so, and a GET renders the 404 view.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function logout(): array
    {
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            return self::notFound();
        }

        if (Auth::check() && !Auth::csrfCheck(Input::post('csrf'))) {
            Flash::set('You are still logged in; please try again.');
        } else {
            Auth::logout();
        }

        self::redirect(BASE . '/');
    }

    /**
     * Add bookmark (POST action): validate and create it, then return to the
     * list the form was on. A GET redirects to the user's own page with the
     * inline add form open (`?add`).
     *
     * Requires a logged-in user. On invalid input the origin list is
     * re-rendered with the inline form, the typed values and the errors.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function add(): array
    {
        Auth::guard();

        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            self::redirect(BASE . '/' . self::ownPage() . '?add');
        }

        $bookmark = new Bookmark();
        $tags = trim(Input::post('tags'));
        $errors = self::apply($bookmark);

        if (!$errors) {
            $bookmark->user = (int) Auth::id();
            $bookmark->saveWithTags($tags);
            Flash::set('Bookmark added.');
            self::redirect(BASE . '/' . self::returnPath());
        }

        [$template, $vars] = self::listFromReturn();

        return [$template, array_merge($vars, [
            'adding' => true, 'formBookmark' => $bookmark, 'formTags' => $tags, 'formErrors' => $errors,
        ])];
    }

    /**
     * Edit bookmark (POST action): validate and save it, then return to the
     * list the form was on. A GET redirects to the user's own page with that
     * row's inline edit form open (`?edit=ID`).
     *
     * Requires a logged-in user who may manage the bookmark; a missing id or a
     * foreign bookmark renders the 404 view (existence is not revealed). On
     * invalid input the origin list is re-rendered with the inline form, the
     * typed values and the errors.
     *
     * @param string $id Bookmark id from the URL (second path segment).
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function edit(string $id): array
    {
        Auth::guard();

        $bookmark = Bookmark::find((int) $id);
        if (!$bookmark || !Auth::canManage($bookmark)) {
            return self::notFound();
        }

        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            self::redirect(BASE . '/' . self::ownPage() . '?edit=' . $bookmark->id);
        }

        $tags = trim(Input::post('tags'));
        $errors = self::apply($bookmark);

        if (!$errors) {
            $bookmark->saveWithTags($tags);
            Flash::set('Bookmark saved.');
            self::redirect(BASE . '/' . self::returnPath());
        }

        [$template, $vars] = self::listFromReturn();

        return [$template, array_merge($vars, [
            'editId' => $bookmark->id, 'formBookmark' => $bookmark, 'formTags' => $tags, 'formErrors' => $errors,
        ])];
    }

    /**
     * Delete bookmark (POST action, the Delete button of the inline edit
     * form), then return to the list the form was on.
     *
     * Requires a logged-in user who may manage the bookmark and a valid CSRF
     * token; anything else (including GET requests) renders the 404 view.
     *
     * @param string $id Bookmark id from the URL (second path segment).
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function delete(string $id): array
    {
        Auth::guard();

        if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !Auth::csrfCheck(Input::post('csrf'))) {
            return self::notFound();
        }

        $bookmark = Bookmark::find((int) $id);
        if (!$bookmark || !Auth::canManage($bookmark)) {
            return self::notFound();
        }

        $bookmark->delete();
        Flash::set('Bookmark deleted.');
        self::redirect(BASE . '/' . self::returnPath());
    }

    /**
     * The list the submitted form was on, as a relative path, so it cannot be turned into an open redirect: the form's
     * hidden `return` field, when it is a known list route with an optional page and, for a tag list, at least one
     * valid name; otherwise, the user's own page.
     *
     * @return string `tag/NAMES`, `user/NAME` or '' (the home list), and `?page=N` if the form had it.
     */
    private static function returnPath(): string
    {
        $return = Input::post('return');

        if (!preg_match('#\A(?:tag/([^/?\#\s]+)|user/[^/?\#\s]+)?(?:\?page=[1-9][0-9]*)?\z#', $return, $match)) {
            return self::ownPage();
        }

        $encodedTags = $match[1] ?? '';

        return $encodedTags === '' || self::tagNames(rawurldecode($encodedTags)) ? $return : self::ownPage();
    }

    /**
     * The logged-in user's own list page (`user/USERNAME`).
     */
    private static function ownPage(): string
    {
        return 'user/' . rawurlencode(Auth::user()['username'] ?? '');
    }

    /**
     * Rebuild the list view the submitted form was on (see `returnPath()`),
     * to re-render it with the inline form when validation fails.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    private static function listFromReturn(): array
    {
        [$path, $query] = array_pad(explode('?', self::returnPath(), 2), 2, '');
        parse_str($query, $params);
        $page = max(1, (int) ($params['page'] ?? 1));

        [$kind, $filter] = array_pad(explode('/', $path), 2, '');
        $filter = rawurldecode($filter);
        $tagNames = $kind === 'tag' ? self::tagNames($filter) : [];

        // The submitted route may hold characters that need encoding.
        return match ($kind) {
            'tag' => self::feed($page, $tagNames, null, self::tagRoute($tagNames)),
            'user' => self::feed($page, [], $filter, 'user/' . rawurlencode($filter)),
            default => self::feed($page, [], null, ''),
        };
    }

    /**
     * Validate a bookmark's title, URL and description.
     *
     * @param Bookmark $bookmark The bookmark to check.
     * @return array<string, string> Error message per invalid field; empty if valid.
     */
    public static function validate(Bookmark $bookmark): array
    {
        $title = preg_match('/\A[\p{Cc}\p{Cf}\p{Z}]*\z/u', $bookmark->title) === 1
            ? 'A title is required.'
            : self::textError('title', $bookmark->title, 255);

        $link = match (true) {
            $bookmark->hlink === '' => 'A URL is required.',
            !self::isValidLink($bookmark->hlink)
                => 'Enter a valid http(s):// URL without spaces or invisible characters.',
            default => self::textError('URL', $bookmark->hlink, 2048),
        };

        return array_filter([
            'title' => $title,
            'link' => $link,
            'description' => self::textError('description', $bookmark->text, 1024),
        ]);
    }

    /**
     * Validate a text's encoding and length.
     *
     * @param string $name What the error calls the text.
     * @param string $text The text to check.
     * @param int $max The maximum length, in characters.
     * @return string|null An error message, or null when the text is fine.
     */
    private static function textError(string $name, string $text, int $max): ?string
    {
        if (!mb_check_encoding($text, 'UTF-8')) {
            return "The {$name} has invalid characters.";
        }

        $excess = mb_strlen($text) - $max;

        return $excess > 0 ? "The {$name} is too long by {$excess} (max {$max} characters)." : null;
    }

    /**
     * Validate a bookmark's tags.
     *
     * @param string $tags Comma-separated tag names, as typed by the user.
     * @return string|null An error message, or null when the tags are fine.
     */
    public static function tagError(string $tags): ?string
    {
        if (!mb_check_encoding($tags, 'UTF-8')) {
            return 'The tags have invalid characters.';
        }

        $names = Bookmark::parseTags($tags);

        if (count($names) > 25) {
            return sprintf('Too many tags: remove %d (max 25).', count($names) - 25);
        }

        foreach ($names as $name) {
            $error = self::textError('tag "' . mb_substr($name, 0, 20) . '..."', $name, 255);

            if ($error !== null) {
                return $error;
            }

            // Browsers resolve `tag/.` and `tag/..` to another page, and nginx refuses `tag/..%2F..`.
            if ($name === '.' || in_array('..', explode('/', $name), true)) {
                return "The tag \"{$name}\" is not allowed.";
            }
        }

        return null;
    }

    /**
     * Whether a string is an acceptable bookmark URL.
     *
     * Accepts only `http`/`https`, and rejects spaces, control and most invisible characters, invalid UTF-8, invalid
     * ports and userinfo (`user:pass@`, a phishing vector). Any host without forbidden characters is fine: an IP,
     * `localhost`, an intranet name or one with accents.
     *
     * @param string $url The URL to check.
     * @return bool
     */
    private static function isValidLink(string $url): bool
    {
        // Some languages and emojis need U+200C and U+200D. Invalid UTF-8 gives false.
        if (preg_match('/(?![\x{200c}\x{200d}])[\p{Cc}\p{Cf}\p{Z}]/u', $url) !== 0) {
            return false;
        }

        $host = '(\[[0-9a-f:.]+\]|[^][%<>\\\\^|:@/?#]+)';

        // parse_url() refuses a port over 65535.
        return preg_match('~\Ahttps?://' . $host . '(:[0-9]*)?([/?#]|\z)~i', $url) === 1 && parse_url($url) !== false;
    }

    /**
     * Fill a bookmark from the submitted form (`$_POST`) and validate it
     * (CSRF included).
     *
     * @param Bookmark $bookmark The bookmark to fill.
     * @return array<string, string> Error message per invalid field; empty if valid.
     */
    private static function apply(Bookmark $bookmark): array
    {
        $bookmark->title = trim(Input::post('title'));
        $bookmark->hlink = trim(Input::post('link'));
        // Browsers send a line break as CRLF.
        $bookmark->text = str_replace("\r\n", "\n", trim(Input::post('description')));
        $bookmark->visibility = isset($_POST['visibility']) ? Visibility::Public : Visibility::Private;

        $errors = self::validate($bookmark);

        $tagError = self::tagError(Input::post('tags'));

        if ($tagError !== null) {
            $errors['tags'] = $tagError;
        }

        if (!Auth::csrfCheck(Input::post('csrf'))) {
            $errors['csrf'] = 'The session expired; please try again.';
        }

        return $errors;
    }

    /**
     * Not found: send a 404 status and render the not-found view.
     *
     * @return array{0: string, 1: array<string, mixed>} Template name and its variables.
     */
    public static function notFound(): array
    {
        http_response_code(404);
        return ['notfound', []];
    }

    /**
     * End the request with a redirect to the given path, which the front controller sends as a `Location` header.
     *
     * @param string $path Absolute URL path to redirect to.
     * @return never
     * @throws Redirect Always.
     */
    public static function redirect(string $path): never
    {
        throw new Redirect($path);
    }

}
