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

const { runScript } = require('./helpers.js');

const IMAGE = 'ghcr.io/javierbeaumont/izartu:latest';
const SHA256 = '1'.repeat(64);

const label = (name) => `{{index .Config.Labels "org.izartu.php.${name}"}}`;
const FORMAT = `{{range .Image}}${label('version')} ${label('sha256')}{{println}}{{end}}`;
const INSPECT = `docker buildx imagetools inspect ${IMAGE} --format '${FORMAT}'`;

describe('latest-php.sh', () => {
    // Runs the script with PLATFORMS, the PHP's version and sha256 on each platform of the image.
    function run(...platforms) {
        return runScript('latest-php.sh', [], { [INSPECT]: platforms.map((php) => `echo '${php}'`).join('\n') });
    }

    test('prints the PHP that every platform names', () => {
        const { status, stdout } = run(`8.5.14 ${SHA256}`, `8.5.14 ${SHA256}`);

        assert.equal(stdout, `PHP_SOURCE_VERSION=8.5.14\nPHP_SHA256=${SHA256}\n`);
        assert.equal(status, 0);
    });

    for (const [name, platforms, message] of [
        [
            'platforms with different PHPs',
            [`8.5.14 ${SHA256}`, `8.5.13 ${SHA256}`],
            `its platforms name different PHPs: 8.5.13 ${SHA256},8.5.14 ${SHA256}`,
        ],
        [
            'an image without the version',
            [` ${SHA256}`],
            "no PHP version in its label org.izartu.php.version: ''",
        ],
        ['an image without the sha256', ['8.5.14 '], "no sha256 in its label org.izartu.php.sha256: ''"],
    ]) {
        test(`refuses ${name}`, () => {
            const { status, stdout, stderr } = run(...platforms);

            assert.equal(stderr, `${IMAGE}: ${message}\n`);
            assert.equal(stdout, '');
            assert.equal(status, 1);
        });
    }

    test("fails with the registry's error", () => {
        const { status, stdout, stderr } = runScript('latest-php.sh', [], { [INSPECT]: 'echo denied >&2; exit 1' });

        assert.equal(stderr, 'denied\n');
        assert.equal(stdout, '');
        assert.equal(status, 1);
    });
});
