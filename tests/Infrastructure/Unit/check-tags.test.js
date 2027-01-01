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

const checkTags = require('../../../.github/scripts/check-tags.js');
const { fakeCore, fakeExec, inspectCommand } = require('./helpers.js');

const COMMIT = 'a'.repeat(40);
const SHA256 = '1'.repeat(64);
const REFS = ['docker.io/o/r:1.2.3', 'docker.io/o/r:latest', 'ghcr.io/o/r:1.2.3', 'ghcr.io/o/r:latest'];

describe('check-tags', () => {
    // Checks the tags of 1.2.3 against PUBLISHED, versions by ref, and gives the messages.
    async function check(published) {
        Object.assign(process.env, {
            PACKAGING: COMMIT,
            PHP_SHA256: SHA256,
            PHP_SOURCE_VERSION: '8.5.14',
            TAGS: '1.2.3 latest',
            VERSION: '1.2.3',
        });

        const answers = REFS.map((ref) => {
            const labels = {
                'org.opencontainers.image.version': published[ref],
                'org.izartu.packaging': COMMIT,
                'org.izartu.php.version': '8.5.14',
                'org.izartu.php.sha256': SHA256,
            };
            const answer = published[ref]
                ? { stdout: JSON.stringify({ config: { Labels: labels } }) }
                : { stderr: `ERROR: ${ref}: not found\n`, exitCode: 1 };

            return [inspectCommand(ref, 'Image'), answer];
        });
        const core = fakeCore();
        const exec = fakeExec({
            [`git rev-parse --verify ${COMMIT}^{commit}`]: { stdout: `${COMMIT}\n` },
            [`git merge-base --is-ancestor ${COMMIT} ${COMMIT}`]: {},
            ...Object.fromEntries(answers),
        });
        await checkTags({ context: { repo: { owner: 'o', repo: 'r' } }, core, exec });

        return core.infos;
    }

    test('accepts, on both registries, unpublished tags and those the version does not move back', async () => {
        assert.deepEqual(await check({ 'docker.io/o/r:latest': '1.2.2' }), [
            'docker.io/o/r:1.2.3: not published',
            'docker.io/o/r:latest: OK',
            'ghcr.io/o/r:1.2.3: not published',
            'ghcr.io/o/r:latest: not published',
        ]);
    });

    test('refuses a version that would move a tag back', async () => {
        await assert.rejects(check({ 'ghcr.io/o/r:latest': '1.3.0' }), {
            message: "izartu 1.2.3 is older than ghcr.io/o/r:latest's 1.3.0",
        });
    });
});
