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

const checkImageRelease = require('../../../.github/scripts/check-image-release.js');
const { fakeExec } = require('./helpers.js');

describe('check-image-release', () => {
    // Checks an image with VERSION against v1.2.3 and its commit, abc.
    function check(version) {
        Object.assign(process.env, { COMMIT: 'abc', IMAGE: 'izartu', TAG: 'v1.2.3' });
        const command = 'docker run --rm --entrypoint cat izartu /var/www/izartu/VERSION';

        return checkImageRelease({ exec: fakeExec({ [command]: { stdout: version } }) });
    }

    test("accepts the tag's VERSION, whatever its comments", async () => {
        await check('# A comment\ndescribe: v1.2.3\ncommit: abc\n');
    });

    test('refuses the VERSION of another commit', async () => {
        await assert.rejects(check('describe: v1.2.3\ncommit: def\n'), {
            message:
                "izartu's VERSION is not v1.2.3's.\n" +
                'Expected:\ndescribe: v1.2.3\ncommit: abc\nFound:\ndescribe: v1.2.3\ncommit: def\n',
        });
    });
});
