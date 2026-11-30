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

// Checks that IMAGE carries TAG's archive: its VERSION, without the comments, names TAG and COMMIT.
const { capture } = require('./commands.js');

module.exports = async ({ exec }) => {
    const { COMMIT: commit, IMAGE: image, TAG: tag } = process.env;
    const expected = `describe: ${tag}\ncommit: ${commit}\n`;

    const version = await capture(exec, 'docker', [
        'run',
        '--rm',
        '--entrypoint',
        'cat',
        image,
        '/var/www/izartu/VERSION',
    ]);
    const actual = version
        .split('\n')
        .filter((line) => !line.startsWith('#'))
        .join('\n');

    if (actual !== expected) {
        throw new Error(`${image}'s VERSION is not ${tag}'s.\nExpected:\n${expected}Found:\n${actual}`);
    }
};
