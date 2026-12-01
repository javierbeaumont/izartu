//  izartu: web bookmark manager based on tags
//
//  Copyright (C) 2011-2026 Javier Beaumont <noreply@javier.beaumont.eus>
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

// Fails if publishing VERSION, with the packaging at commit PACKAGING and PHP PHP_SOURCE_VERSION (sha256 PHP_SHA256),
// would move one of TAGS back.
const { checkTag } = require('./commands.js');

module.exports = async ({ context, core, exec }) => {
    const { PACKAGING, PHP_SHA256, PHP_SOURCE_VERSION, TAGS, VERSION } = process.env;
    const php = { version: PHP_SOURCE_VERSION, sha256: PHP_SHA256 };

    for (const registry of ['docker.io', 'ghcr.io']) {
        for (const tag of TAGS.split(' ')) {
            const ref = `${registry}/${context.repo.owner}/${context.repo.repo}:${tag}`;
            core.info(`${ref}: ${(await checkTag(exec, ref, VERSION, PACKAGING, php)) ? 'OK' : 'not published'}`);
        }
    }
};
