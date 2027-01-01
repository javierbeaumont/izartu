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

const assert = require('node:assert/strict');
const { describe, test } = require('node:test');

const checkPhp = require('../../../.github/scripts/check-php.js');
const { fakeCore, fakeExec, inspectCommand, phpNetCommand } = require('./helpers.js');

const IMAGE = 'ghcr.io/o/r:latest';

describe('check-php', () => {
    for (const [name, published, newer] of [
        ["newer than the image's", '8.5.13', true],
        ["the image's", '8.5.14', false],
    ]) {
        test(`gives ${newer} if php.net's patch is ${name}`, async () => {
            process.env.IMAGE = IMAGE;

            const core = fakeCore();
            const php = { version: '8.5.14', source: [{ filename: 'php-8.5.14.tar.xz', sha256: '1'.repeat(64) }] };
            const image = { config: { Labels: { 'org.izartu.php.version': published } } };
            const exec = fakeExec({
                'git ls-tree --name-only HEAD:docker/dev/': { stdout: 'php-8.5\n' },
                [phpNetCommand('8.5')]: { stdout: JSON.stringify(php) },
                [inspectCommand(IMAGE, 'Image')]: { stdout: JSON.stringify({ 'linux/amd64': image }) },
            });
            await checkPhp({ core, exec });

            assert.deepEqual(core.outputs, { newer });
            assert.equal(core.written, `PHP 8.5.14 on php.net, ${published} in ${IMAGE}\n`);
        });
    }
});
