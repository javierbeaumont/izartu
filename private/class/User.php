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
 * User records: look up accounts for authentication.
 */
class User extends Crud
{
    /** The roles a user account may hold. */
    public const ROLES = ['owner', 'admin', 'user'];

    /**
     * Usernames no account may take, compared case-insensitively: `me` backs
     * the `/user/me` alias for one's own page.
     */
    public const RESERVED = ['me'];

    /**
     * Validate the fields needed to create a user account.
     *
     * @param string $email Email address (identity + login).
     * @param string $username Public display name.
     * @param string $password Plain password (checked before hashing).
     * @param string $role One of `self::ROLES`.
     * @return array<string, string> Error message per invalid field; empty if valid.
     */
    public static function validate(
        string $email,
        string $username,
        #[\SensitiveParameter]
        string $password,
        string $role,
    ): array {
        $errors = [];

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255) {
            $errors['email'] = 'A valid email address (max 255 characters) is required.';
        }

        // Reserved first: `me` is too short for the format rule, which would
        // otherwise mask the real reason.
        if (in_array(strtolower($username), self::RESERVED, true)) {
            $errors['username'] = 'That username is reserved.';
        } elseif (!preg_match('/^[A-Za-z0-9_-]{3,32}$/', $username)) {
            $errors['username'] = 'Username must be 3-32 characters of letters, digits, "_" or "-".';
        }

        $error = self::passwordError($password);

        if ($error !== null) {
            $errors['password'] = $error;
        }

        if (!in_array($role, self::ROLES, true)) {
            $errors['role'] = 'Role must be one of: ' . implode(', ', self::ROLES) . '.';
        }

        return $errors;
    }

    /**
     * The reason to refuse a password, if there is one.
     *
     * @param string $password Plain password (checked before hashing).
     * @return string|null The error message, or null for an acceptable password.
     */
    public static function passwordError(#[\SensitiveParameter] string $password): ?string
    {
        return mb_strlen($password) < 8 ? 'Password must be at least 8 characters.' : null;
    }

    /**
     * Find a user by email address.
     *
     * @param string $email Normalised (lower-case) email to look up.
     * @return array{id: int, username: string, email: string,
     *   hash: string, role: string}|null The user row, or null if no user has
     *   that email.
     */
    public function findByEmail(string $email): ?array
    {
        $param = [[':email', $email, PDO::PARAM_STR, 255]];

        /**
         * @var list<array{id: int, username: string,
         *   email: string, hash: string, role: string}> $rows
         */
        $rows = $this->read(
            <<<'SQL'
            SELECT
                `id`, `username`, `email`, `hash`, `role`
            FROM `user`
            WHERE
                `email` = :email
            SQL,
            $param,
        );

        return $rows[0] ?? null;
    }

    /**
     * Find a user's password hash.
     *
     * @param int $id The user's id.
     * @return string|null The hash, or null if no user has that id.
     */
    public function hashOf(int $id): ?string
    {
        /** @var list<array{hash: string}> $rows */
        $rows = $this->read(
            <<<'SQL'
            SELECT
                `hash`
            FROM `user`
            WHERE
                `id` = :id
            SQL,
            [[':id', $id, PDO::PARAM_INT, 255]],
        );

        return $rows[0]['hash'] ?? null;
    }

    /**
     * Replace a user's password hash, unless it changed since it was read.
     *
     * @param int $id The user's id.
     * @param string $old The hash as it was read.
     * @param string $new The hash to store.
     * @return bool Whether the hash was replaced.
     */
    public function replaceHash(int $id, string $old, string $new): bool
    {
        $query = self::db()->prepare(
            <<<'SQL'
            UPDATE `user`
            SET
                `hash` = :new
            WHERE
                `id` = :id
                AND `hash` = :old
            SQL,
        );
        $query->execute([':new' => $new, ':id' => $id, ':old' => $old]);

        return $query->rowCount() === 1;
    }

}
