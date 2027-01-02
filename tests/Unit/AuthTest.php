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

use PHPUnit\Framework\TestCase;

final class AuthTest extends TestCase
{
    protected function setUp(): void
    {
        $_SESSION = [];
    }

    protected function tearDown(): void
    {
        // The rest of the suite needs PHP's own session handler and a session open (see tests/bootstrap.php).
        session_write_close();
        session_module_name('files');
        session_id('');
        Auth::start();
        $_SESSION = [];
    }

    public function testStartOpensASessionAndASecondCallLeavesItAlone(): void
    {
        Auth::logout();

        Auth::start();
        $id = session_id();

        $this->assertSame(PHP_SESSION_ACTIVE, session_status());
        Auth::start();
        $this->assertSame($id, session_id());
    }

    public function testLogoutEmptiesAndDestroysTheSession(): void
    {
        $_SESSION['user'] = ['id' => 7, 'role' => 'user'];

        Auth::logout();

        $this->assertSame([], $_SESSION);
        $this->assertFalse(Auth::check());
        $this->assertSame(PHP_SESSION_NONE, session_status());
    }

    public function testALogoutWithoutASessionDoesNothing(): void
    {
        Auth::logout();

        Auth::logout();

        $this->assertSame(PHP_SESSION_NONE, session_status());
    }

    public function testTheCsrfTokenOpensASession(): void
    {
        Auth::logout();

        $token = Auth::csrfToken();

        $this->assertSame(PHP_SESSION_ACTIVE, session_status());
        $this->assertTrue(Auth::csrfCheck($token));
    }

    public function testTheSessionCookieIsHardened(): void
    {
        Auth::logout();
        Auth::start();

        $cookie = session_get_cookie_params();

        $this->assertSame([SESSION_DAYS * 86400, true, 'Lax', '/', false], [
            $cookie['lifetime'], $cookie['httponly'], $cookie['samesite'], $cookie['path'], $cookie['secure'],
        ]);
    }

    public function testOverHttpsTheSessionCookieIsSecure(): void
    {
        Auth::logout();
        $_SERVER['HTTPS'] = 'on';

        try {
            Auth::start();

            $this->assertTrue(session_get_cookie_params()['secure']);
        } finally {
            unset($_SERVER['HTTPS']);
        }
    }

    /**
     * Regression: PHP's default before 8.6 opened a session under whatever id the browser sent.
     */
    public function testAnIdPhpDidNotCreateIsReplaced(): void
    {
        $planted = 'planted' . bin2hex(random_bytes(4));
        Auth::logout();
        session_id($planted);

        Auth::start();

        $this->assertNotSame($planted, session_id());
    }

    /**
     * @return array<string, array{int|null, bool}> The seconds since the session's last use, null when it holds none,
     *   and whether its user is still logged in.
     */
    public static function idleTimes(): array
    {
        return [
            'no last use, as in a session older than the check' => [null, true],
            'within the lifetime' => [SESSION_DAYS * 86400 - 60, true],
            'past the lifetime' => [SESSION_DAYS * 86400 + 60, false],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('idleTimes')]
    public function testASessionUnusedForLongerThanItsLifetimeIsOver(?int $idle, bool $kept): void
    {
        $_SESSION = ['user' => self::user()];
        if ($idle !== null) {
            $_SESSION['last_use'] = time() - $idle;
        }
        $id = session_id();
        $file = (session_save_path() ?: sys_get_temp_dir()) . "/sess_{$id}";
        session_write_close();

        Auth::start();

        $this->assertSame($kept, Auth::check());
        $this->assertSame($kept, session_id() === $id);
        $this->assertSame($kept, is_file($file));
        $this->assertSame((string) (SESSION_DAYS * 86400), ini_get('session.gc_maxlifetime'));
    }

    public function testIdIsNullForAnonymousAndSetWhenLoggedIn(): void
    {
        $this->assertNull(Auth::id());

        $_SESSION['user'] = ['id' => 7, 'role' => 'user'];
        $this->assertSame(7, Auth::id());
    }

    public function testAnonymousCannotManage(): void
    {
        $this->assertFalse(Auth::canManage(self::bookmark(Visibility::Public)));
        $this->assertFalse(Auth::canManage(self::bookmark(Visibility::Private)));
    }

    public function testTheOwnerOfTheBookmarkCanManageIt(): void
    {
        $_SESSION['user'] = ['id' => 1, 'role' => 'user'];

        $this->assertTrue(Auth::canManage(self::bookmark(Visibility::Public)));
        $this->assertTrue(Auth::canManage(self::bookmark(Visibility::Private)));
    }

    public function testARegularUserCannotManageForeignBookmarks(): void
    {
        $_SESSION['user'] = ['id' => 2, 'role' => 'user'];

        $this->assertFalse(Auth::canManage(self::bookmark(Visibility::Public)));
        $this->assertFalse(Auth::canManage(self::bookmark(Visibility::Private)));
    }

    public function testAdminAndOwnerRolesCanManageForeignPublicBookmarks(): void
    {
        foreach (['admin', 'owner'] as $role) {
            $_SESSION['user'] = ['id' => 2, 'role' => $role];

            $this->assertTrue(Auth::canManage(self::bookmark(Visibility::Public)), $role);
        }
    }

    public function testNoRoleManagesSomeoneElsesPrivateBookmark(): void
    {
        foreach (['admin', 'owner'] as $role) {
            $_SESSION['user'] = ['id' => 2, 'role' => $role];

            $this->assertFalse(Auth::canManage(self::bookmark(Visibility::Private)), $role);
        }
    }

    public function testCsrfTokenIsCreatedOnceAndValidates(): void
    {
        $token = Auth::csrfToken();

        $this->assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $token);
        $this->assertSame($token, Auth::csrfToken());
        $this->assertTrue(Auth::csrfCheck($token));
    }

    public function testCsrfCheckRejectsWrongOrMissingTokens(): void
    {
        $this->assertFalse(Auth::csrfCheck('anything'), 'no token in the session yet');

        Auth::csrfToken();

        $this->assertFalse(Auth::csrfCheck(str_repeat('0', 64)));
        $this->assertFalse(Auth::csrfCheck(null));
    }

    public function testVerifyAcceptsTheRightPassword(): void
    {
        $this->assertTrue(self::probe()::probeVerify(self::user(), 'secret123'));
    }

    public function testVerifyRejectsAWrongPassword(): void
    {
        $this->assertFalse(self::probe()::probeVerify(self::user(), 'wrong'));
    }

    public function testVerifyRejectsAnUnknownUser(): void
    {
        $this->assertFalse(self::probe()::probeVerify(null, 'secret123'));
    }

    public function testVerifyRejectsACorruptHash(): void
    {
        $this->assertFalse(self::probe()::probeVerify(['hash' => 'not a hash'] + self::user(), 'secret123'));
    }

    /**
     * Regression: the dummy hash was fixed at bcrypt cost 12 while `password_hash()` uses 10 on PHP 8.2 and 8.3, so an
     * unknown email took about four times as long as a real one, and the response time told which accounts exist.
     */
    public function testTheDummyHashCostsWhatARealHashDoes(): void
    {
        $real = password_get_info(password_hash('secret123', PASSWORD_DEFAULT));
        $dummy = password_get_info(self::probe()::probeDummyHash());

        $this->assertSame([$real['algo'], $real['options']], [$dummy['algo'], $dummy['options']]);
    }

    /**
     * Regression: under strict mode, on by default since PHP 8.6, the id had no user prefix, and passwd.php and
     * deluser.php could not end the session.
     */
    public function testLoginMovesTheSessionToAnIdThatStartsWithTheUserIdAndKeepsItsData(): void
    {
        $before = session_id();
        $_SESSION['flash'] = 'kept';

        self::probe()::probeLogin(self::user());

        $this->assertNotSame($before, session_id());
        $this->assertMatchesRegularExpression('/^1-[0-9a-f]{32}$/', (string) session_id());
        $this->assertSame('kept', $_SESSION['flash']);
        $this->assertSame(['id' => 1, 'username' => 'owner', 'role' => 'owner'], Auth::user());
        $this->assertFileDoesNotExist((session_save_path() ?: sys_get_temp_dir()) . "/sess_{$before}");
    }

    /**
     * A login that kept the old id would share the session with whoever knew that id, and passwd.php and deluser.php
     * could not end it.
     */
    public function testALoginThatCannotChangeTheSessionIdFails(): void
    {
        $auth = new class extends Auth {
            public static function probeLogin(array $user): void
            {
                self::login($user);
            }

            protected static function sessionHandler(int $user): UserSessionHandler
            {
                return new class ($user) extends UserSessionHandler {
                    public function destroy(string $id): bool
                    {
                        return false;
                    }
                };
            }
        };

        try {
            // PHP warns too.
            @$auth::probeLogin(self::user());
            $this->fail('The login went on.');
        } catch (RuntimeException $e) {
            $this->assertSame('PHP could not move the session to a new id.', $e->getMessage());
        }

        $this->assertFalse(Auth::check());
    }

    /**
     * Regression: whoever knew the anonymous session's token knew the logged-in session's too.
     */
    public function testLoginReplacesTheCsrfToken(): void
    {
        $before = Auth::csrfToken();

        self::probe()::probeLogin(self::user());

        $this->assertFalse(Auth::csrfCheck($before));
        $this->assertNotSame($before, Auth::csrfToken());
    }

    /**
     * @return array<string, array{int, string, array{string, string}}> A user, a `session.save_path`, and the directory
     *   and pattern expected for it.
     */
    public static function savePaths(): array
    {
        $tmp = sys_get_temp_dir();

        return [
            'empty: the temporary directory' => [7, '', [$tmp, "{$tmp}/sess_7-*"]],
            'a directory' => [7, '/var/lib/php/sessions', ['/var/lib/php/sessions', '/var/lib/php/sessions/sess_7-*']],
            'a trailing slash' => [7, '/srv/sessions/', ['/srv/sessions', '/srv/sessions/sess_7-*']],
            'two levels' => [7, '2;/srv/sessions', ['/srv/sessions', '/srv/sessions/7/-/sess_7-*']],
            'two levels, a two-digit user id' => [70, '2;/srv/sessions', [
                '/srv/sessions', '/srv/sessions/7/0/sess_70-*',
            ]],
            'three levels, one past the prefix, with a mode' => [7, '3;0600;/srv/sessions', [
                '/srv/sessions', '/srv/sessions/7/-/*/sess_7-*',
            ]],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('savePaths')]
    public function testAUsersSessionFilesAreFoundByTheirPrefix(int $user, string $savePath, array $expected): void
    {
        $this->assertSame($expected, self::probe()::probeSessionFiles($user, $savePath));
    }

    private static function user(): array
    {
        return [
            'id' => 1,
            'username' => 'owner',
            'email' => 'owner@izartu.test',
            'hash' => password_hash('secret123', PASSWORD_BCRYPT, ['cost' => 4]),
            'role' => 'owner',
        ];
    }

    private static function bookmark(Visibility $visibility): Bookmark
    {
        $bookmark = new Bookmark();
        $bookmark->user = 1;
        $bookmark->visibility = $visibility;

        return $bookmark;
    }

    private static function probe(): Auth
    {
        return new class extends Auth {
            public static function probeVerify(?array $user, string $password): bool
            {
                return self::verify($user, $password);
            }

            public static function probeLogin(array $user): void
            {
                self::login($user);
            }

            public static function probeDummyHash(): string
            {
                return self::dummyHash();
            }

            public static function probeSessionFiles(int $user, string $savePath): array
            {
                return self::sessionFiles($user, $savePath);
            }
        };
    }
}
