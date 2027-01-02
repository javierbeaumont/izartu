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

use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

final class FrontControllerTest extends TestCase
{
    private const DB = 'izartu_migration_test';

    /** @var resource|null The built-in server of the current test. */
    private $server = null;

    private string $logFile = '';

    private string $sessions = '';

    protected function setUp(): void
    {
        $this->sessions = sys_get_temp_dir() . '/izartu-sessions-' . bin2hex(random_bytes(4));
        mkdir($this->sessions);
    }

    protected function tearDown(): void
    {
        if (is_resource($this->server)) {
            proc_terminate($this->server);
            proc_close($this->server);
        }

        if (is_file($this->logFile)) {
            unlink($this->logFile);
        }

        array_map('unlink', $this->sessionFiles());
        rmdir($this->sessions);
    }

    public function testAnUnreachableDatabaseAnswers503AndKeepsTheCauseInTheLog(): void
    {
        [$headers, $body, $logged] = $this->request(['DB_PORT' => '1', 'DEBUG' => '']);

        $this->assertStringContainsString(' 503 ', $headers[0]);
        $this->assertContains('Retry-After: 60', $headers);
        $this->assertStringContainsString('<h2>Not available</h2>', $body);
        $this->assertStringNotContainsString('DatabaseUnavailable', $body);
        $this->assertStringContainsString('DatabaseUnavailable', $logged);
        $this->assertStringContainsString('View::render()', $logged, 'the trace has no arguments');
    }

    public function testADatabaseBehindTheCodeAnswers503AndTellsTheOperatorInTheLog(): void
    {
        $pdo = new PDO(Database::dsn(DB_HOST, DB_PORT, self::DB), DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);
        $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
        if ($tables !== []) {
            $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
            $pdo->exec('DROP TABLE `' . implode('`, `', $tables) . '`');
            $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        }
        // Only the first statement, the migration table: a database with no migration applied.
        $baseline = Migration::statements((string) file_get_contents(PRIVATE_DIR . 'migration/0001-baseline.sql'));
        $pdo->exec($baseline[0]);

        [$headers, $body, $logged] = $this->request(['DB_NAME' => self::DB, 'DEBUG' => '']);

        $this->assertStringContainsString(' 503 ', $headers[0]);
        $this->assertStringContainsString('<h2>Upgrading</h2>', $body);
        $this->assertStringContainsString('run php private/cli/migrate.php', $logged);
    }

    /**
     * Regression: without a php.ini, a bootstrap that threw answered 200, its error and file paths on the page, and
     * logged nothing.
     */
    public function testAFailingBootstrapAnswers500AndKeepsTheCauseInTheLog(): void
    {
        [$headers, $body, $logged] = $this->request(['TIMEZONE' => 'Europe/Nowhere', 'DEBUG' => '']);

        $this->assertStringContainsString(' 500 ', $headers[0]);
        $this->assertSame('', $body);
        $this->assertStringContainsString('Unknown TIMEZONE "Europe/Nowhere"', $logged);
    }

    public function testInDebugModeThePageShowsTheCause(): void
    {
        [, $body] = $this->request(['DB_PORT' => '1', 'DEBUG' => '1']);

        $this->assertStringContainsString('DatabaseUnavailable', $body);
        $this->assertStringContainsString(htmlspecialchars("View::render('home', "), $body);
    }

    #[TestWith([['DEBUG' => ''], '200'], 'a page')]
    #[TestWith([['DEBUG' => '', 'DB_PORT' => '1'], '503'], 'an error page')]
    #[TestWith([['DEBUG' => '', 'TIMEZONE' => 'Europe/Nowhere'], '500'], 'a failing bootstrap')]
    public function testEveryAnswerCarriesTheSecurityHeaders(array $env, string $status): void
    {
        [$headers] = $this->request($env);

        $this->assertStringContainsString(" {$status} ", $headers[0]);
        $this->assertContains(
            "Content-Security-Policy: default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; "
                . "form-action 'self'; base-uri 'self'; frame-ancestors 'none'",
            $headers,
        );
        $this->assertContains('X-Content-Type-Options: nosniff', $headers);
        $this->assertContains('Referrer-Policy: same-origin', $headers);
    }

    /**
     * Regression: every request without a session cookie created a session file, so a crawler could fill the disk.
     */
    public function testAnAnonymousVisitOpensNoSession(): void
    {
        [$headers, $body] = $this->request(['DEBUG' => '']);

        $this->assertStringContainsString(' 200 ', $headers[0]);
        $this->assertStringContainsString('<a href="login">Login</a>', $body);
        $this->assertSame([], preg_grep('/^Set-Cookie:/i', $headers));
        $this->assertSame([], $this->sessionFiles());
        $this->assertContains('Cache-Control: no-store, no-cache, must-revalidate', $headers);
    }

    public function testTheLoginFormOpensASessionForItsToken(): void
    {
        [$headers, $body] = $this->request(['DEBUG' => ''], '/login');

        $this->assertCount(1, preg_grep('/^Set-Cookie: PHPSESSID=/i', $headers));
        $this->assertCount(1, $this->sessionFiles());
        $this->assertSame(1, preg_match('/name="csrf" value="([0-9a-f]{64})"/', $body, $match));
        $session = (string) file_get_contents($this->sessionFiles()[0]);
        $this->assertStringContainsString($match[1], $session);
        $this->assertStringContainsString('last_use|i:', $session);
        $this->assertContains('Cache-Control: no-store, no-cache, must-revalidate', $headers);
    }

    public function testASessionCookieKeepsTheUserLoggedIn(): void
    {
        $id = $this->loggedInSession(time() - 3500);

        [$headers, $body] = $this->request(['DEBUG' => ''], '/', "PHPSESSID={$id}");

        $this->assertStringContainsString('<button type="submit">Logout</button>', $body);
        $this->assertSame([], preg_grep('/^Set-Cookie:/i', $headers));
    }

    public function testAnHourAfterItsLastUseTheSessionAndItsCookieAreRenewed(): void
    {
        $start = time();
        $id = $this->loggedInSession($start - 3700);

        $env = ['DEBUG' => '', 'SESSION_DAYS' => '3', 'BASE' => '/bookmarks'];
        [$headers] = $this->request($env, '/bookmarks/', "PHPSESSID={$id}");

        $session = (string) file_get_contents("{$this->sessions}/sess_{$id}");
        $this->assertSame(1, preg_match('/last_use\|i:(\d+);/', $session, $lastUse));
        $this->assertGreaterThanOrEqual($start, (int) $lastUse[1]);

        $cookies = array_values((array) preg_grep('/^Set-Cookie:/i', $headers));
        $this->assertCount(1, $cookies);
        $this->assertSame(1, preg_match(
            "/^Set-Cookie: PHPSESSID={$id}; expires=([^;]+); Max-Age=\d+; path=\/bookmarks; HttpOnly; SameSite=Lax$/i",
            $cookies[0],
            $cookie,
        ));
        $this->assertSame((int) $lastUse[1] + 3 * 86400, strtotime($cookie[1]));
    }

    /**
     * Regression: a cookie with a made-up id left a new session file on every request.
     */
    public function testACookieWhoseSessionIsGoneIsDeletedAndLeavesNoSession(): void
    {
        [$headers, $body] = $this->request(['DEBUG' => ''], '/', 'PHPSESSID=7-' . bin2hex(random_bytes(16)));

        $this->assertStringContainsString(' 200 ', $headers[0]);
        $this->assertStringContainsString('<a href="login">Login</a>', $body);
        $this->assertCount(1, preg_grep('/^Set-Cookie:/i', $headers));
        $this->assertCount(1, preg_grep('/^Set-Cookie: PHPSESSID=deleted;/i', $headers));
        $this->assertSame([], $this->sessionFiles());
    }

    public function testTheLoginFormReplacesACookieWhoseSessionIsGone(): void
    {
        $id = '7-' . bin2hex(random_bytes(16));

        [$headers] = $this->request(['DEBUG' => ''], '/login', "PHPSESSID={$id}");

        $this->assertCount(1, $this->sessionFiles());
        $new = substr(basename($this->sessionFiles()[0]), strlen('sess_'));
        $this->assertNotSame($id, $new);
        $this->assertCount(1, preg_grep('/^Set-Cookie:/i', $headers));
        $this->assertCount(1, preg_grep("/^Set-Cookie: PHPSESSID={$new};/i", $headers));
    }

    /**
     * Regression: another site's form, sent to `/login` without the user's cookie, got a new one that replaced it and
     * so logged the user out.
     */
    public function testALoginWithoutASessionOpensNone(): void
    {
        [$headers] = $this->request(['DEBUG' => ''], '/login', '', ['csrf' => 'token', 'email' => 'a@b.test']);

        $this->assertContains('Location: /login?expired', $headers);
        $this->assertSame([], preg_grep('/^Set-Cookie:/i', $headers));
        $this->assertSame([], $this->sessionFiles());
    }

    public function testALogoutDeletesTheSessionAndItsCookie(): void
    {
        $id = $this->loggedInSession(time() - 3700);

        [$headers] = $this->request(['DEBUG' => ''], '/logout', "PHPSESSID={$id}", ['csrf' => 'token']);

        $this->assertContains('Location: /', $headers);
        $this->assertSame([], $this->sessionFiles());
        $this->assertCount(1, preg_grep('/^Set-Cookie:/i', $headers));
        $this->assertCount(1, preg_grep('/^Set-Cookie: PHPSESSID=deleted;.* Max-Age=0;/i', $headers));
    }

    /**
     * Write the session file of a logged-in user, with `token` as its CSRF token.
     *
     * @param int $lastUse When the session was last used, as a Unix timestamp.
     * @return string The session's id.
     */
    private function loggedInSession(int $lastUse): string
    {
        $id = '7-' . bin2hex(random_bytes(16));
        $user = ['id' => 7, 'username' => 'reader', 'role' => 'user'];
        file_put_contents(
            "{$this->sessions}/sess_{$id}",
            'user|' . serialize($user) . 'csrf|' . serialize('token') . 'last_use|' . serialize($lastUse),
        );

        return $id;
    }

    /**
     * @return list<string> The session files in the test's directory.
     */
    private function sessionFiles(): array
    {
        return glob("{$this->sessions}/sess_*") ?: [];
    }

    /**
     * Request a page from PHP's built-in server, with the front controller as its router and
     * `session.cache_limiter=public`, which lets browsers cache the pages with a session.
     *
     * @param array<string, string> $env Variables to set on top of the current environment.
     * @param string $path The page's path.
     * @param string $cookie The `Cookie` header, empty for none.
     * @param array<string, string> $post The fields to send with a POST, empty for a GET.
     * @return array{list<string>, string, string} The response headers, its body and what the server logged.
     */
    private function request(array $env, string $path = '/', string $cookie = '', array $post = []): array
    {
        do {
            $port = random_int(20000, 40000);
        } while (@fsockopen('127.0.0.1', $port));

        $this->logFile = (string) tempnam(sys_get_temp_dir(), 'izartu-log-');
        $this->server = proc_open(
            [
                PHP_BINARY, '-d', 'error_log=' . $this->logFile, '-d', 'session.save_path=' . $this->sessions,
                '-d', 'session.cache_limiter=public', '-S', '127.0.0.1:' . $port, PUBLIC_DIR . 'index.php',
            ],
            [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
            $pipes,
            PUBLIC_DIR,
            array_merge(getenv(), $env),
        );

        $deadline = microtime(true) + 5;
        while (!@fsockopen('127.0.0.1', $port) && microtime(true) < $deadline) {
            usleep(50000);
        }

        $response = fopen(
            'http://127.0.0.1:' . $port . $path,
            'r',
            false,
            stream_context_create(['http' => [
                'ignore_errors' => true,
                'follow_location' => 0,
                'method' => $post === [] ? 'GET' : 'POST',
                'header' => [
                    ...($cookie === '' ? [] : ["Cookie: {$cookie}"]),
                    ...($post === [] ? [] : ['Content-Type: application/x-www-form-urlencoded']),
                ],
                'content' => http_build_query($post),
            ]]),
        );
        $this->assertIsResource($response, 'the server answers');
        $headers = stream_get_meta_data($response)['wrapper_data'];
        $body = (string) stream_get_contents($response);
        fclose($response);

        return [$headers, $body, (string) file_get_contents($this->logFile)];
    }
}
