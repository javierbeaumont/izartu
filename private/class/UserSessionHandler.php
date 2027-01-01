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
 * PHP's own session handler, except that the ids it creates start with a user's id: `<id>-<random>`.
 *
 * Strict mode refuses an id set with `session_id()` that has no session yet, so the prefix is added where PHP creates
 * the id. Before 8.6, PHP does not validate ids under this handler: use it only to move a session already open.
 */
class UserSessionHandler extends SessionHandler
{
    /**
     * @param int $user The user's id.
     */
    public function __construct(private readonly int $user) {}

    /**
     * Create a session id.
     *
     * @return string `<id>-<random>`.
     */
    public function create_sid(): string
    {
        /** @var string $random */
        $random = parent::create_sid();

        return "{$this->user}-{$random}";
    }
}
