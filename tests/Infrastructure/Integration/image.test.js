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
const { execFileSync } = require('node:child_process');
const { rmSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { describe, test } = require('node:test');

const { repository, runScript } = require('./helpers.js');

const BUILD =
    'docker build --load --target release --build-context source=TMP --build-arg PHP_SHA256' +
    ' --build-arg PHP_SOURCE_VERSION';
const FRESH_BUILD = `${BUILD} --no-cache-filter system -t izartu:test .`;

// Prints the files of the build context `source`, but the script, with their modes and contents.
const LIST = 'cd "${6#source=}" && for file in $(ls -p | grep -v /); do stat -c "%n %a $(cat $file)" $file; done';

// Git has no identity, as in CI's checkout, and may not guess one.
const env = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.useConfigOnly', GIT_CONFIG_VALUE_0: 'true' };

describe('image.sh', () => {
    const run = (root, args, answers) => runScript('image.sh', args, answers, { root, env });

    test('builds the tracked files as they are, staged or not, without the untracked ones', () => {
        const root = repository('image.sh', { changed: 'old', same: 'same' });
        writeFileSync(join(root, 'changed'), 'new');
        writeFileSync(join(root, 'staged'), 'staged');
        execFileSync('git', ['-C', root, 'add', 'staged']);
        writeFileSync(join(root, 'untracked'), 'untracked');
        const { status, stdout } = run(root, ['izartu:test'], { [FRESH_BUILD]: LIST });

        assert.equal(stdout, 'changed 644 new\nsame 644 same\nstaged 644 staged\n');
        assert.equal(status, 0);
    });

    test('builds the last commit if nothing has changed', () => {
        const { status, stdout } = run(repository('image.sh', { same: 'same' }), ['izartu:test'], {
            [FRESH_BUILD]: LIST,
        });

        assert.equal(stdout, 'same 644 same\n');
        assert.equal(status, 0);
    });

    test('keeps the cache of the system stage with --cached', () => {
        const answers = { [`${BUILD} -t izartu:test .`]: '' };
        const { status, commands } = run(repository('image.sh', {}), ['--cached', 'izartu:test'], answers);

        assert.deepEqual(commands, Object.keys(answers));
        assert.equal(status, 0);
    });

    test('builds nothing if git fails, even midway', () => {
        // The first file fills the first block git writes, so what is written before the failure is a valid archive.
        const root = repository('image.sh', { a: 'a'.repeat(8704), same: 'same' });
        const blob = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD:same'], { encoding: 'utf8' }).trim();
        rmSync(join(root, '.git/objects', blob.slice(0, 2), blob.slice(2)));
        const { status, stderr, commands } = run(root, ['izartu:test']);

        assert.match(stderr, new RegExp(blob));
        assert.deepEqual(commands, []);
        assert.notEqual(status, 0);
    });

    test('shows its usage without an image', () => {
        const { status, stderr } = run(repository('image.sh', {}), ['--cached', '']);

        assert.match(stderr, /^usage: \S+ \[--cached\] IMAGE, /);
        assert.equal(status, 2);
    });
});
