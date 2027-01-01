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
const { chmodSync, mkdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { describe, test } = require('node:test');

const { runScript, temporaryDirectory } = require('./helpers.js');

const IMAGE = 'izartu:rebuilt';
const PUBLISHED = 'ghcr.io/o/r:1.2.3';
const PULLED = 'ghcr.io/o/r@sha256:a';

const MATCH = 'and .Platform (eq .Platform.OS "linux") (eq .Platform.Architecture "arm64")';
const FORMAT = `{{range .Manifest.Manifests}}{{if ${MATCH}}}{{println .Digest}}{{end}}{{end}}`;
const INSPECT = `docker buildx imagetools inspect ${PUBLISHED} --format '${FORMAT}'`;
const COPY_PUBLISHED = 'docker cp published:/var/www/izartu -';
const RUN_LIST = `docker run --rm -i --user root --entrypoint sh ${IMAGE} -c SCRIPT`;

// Removes /tmp/code, which in the script goes with the listing's container.
const LIST = '[ ! -e /tmp/code ] || exit 1; sh -c "$SCRIPT"; status=$?; rm -rf /tmp/code; exit $status';

const DATE = new Date('2026-01-01T00:00:00Z');

// A directory with an image's code, its files named after what a test changes in them.
function codeDirectory() {
    const directory = temporaryDirectory({ 'izartu/content': 'one', 'izartu/date': '', 'izartu/mode': '' });
    symlinkSync('content', join(directory, 'izartu/link'));
    mkdirSync(join(directory, 'izartu/directory'));

    for (const name of ['content', 'date', 'mode']) {
        utimesSync(join(directory, 'izartu', name), DATE, DATE);
    }

    return directory;
}

describe('check-rebuild.sh', () => {
    // Checks the code in the directory REBUILT against the one in PUBLISHED; ANSWERS replace those of docker.
    function check(published, rebuilt, answers = {}) {
        return runScript('check-rebuild.sh', [IMAGE, PUBLISHED], {
            [`docker image inspect --format {{.Os}}/{{.Architecture}} ${IMAGE}`]: 'echo linux/arm64',
            [INSPECT]: 'echo sha256:a',
            [`docker pull ${PULLED}`]: '',
            [`docker create ${PULLED}`]: 'echo published',
            [`docker create ${IMAGE}`]: 'echo rebuilt',
            [COPY_PUBLISHED]: `tar -c -C '${published}' izartu`,
            'docker cp rebuilt:/var/www/izartu -': `tar -c -C '${rebuilt}' izartu`,
            [RUN_LIST]: LIST,
            'docker rm -f published': '',
            'docker rm -f published rebuilt': '',
            [`docker rmi ${PULLED}`]: '',
            ...answers,
        });
    }

    test("accepts the same code, whatever its directories' dates, and removes what it created and pulled", () => {
        const rebuilt = codeDirectory();
        utimesSync(join(rebuilt, 'izartu/directory'), DATE, DATE);
        const { status, stdout, stderr, commands } = check(codeDirectory(), rebuilt);

        assert.equal(stderr, '');
        assert.equal(stdout, 'REBUILD OK\n');
        assert.equal(status, 0);
        assert.deepEqual(commands.slice(-2), ['docker rm -f published rebuilt', `docker rmi ${PULLED}`]);
    });

    test('refuses code with another content, date, mode or link, and shows each', () => {
        const rebuilt = codeDirectory();
        const path = (name) => join(rebuilt, 'izartu', name);
        writeFileSync(path('content'), 'two');
        utimesSync(path('content'), DATE, DATE);
        utimesSync(path('date'), DATE, new Date('2026-01-02T00:00:00Z'));
        chmodSync(path('mode'), 0o600);
        rmSync(path('link'));
        symlinkSync('date', path('link'));

        const { status, stderr } = check(codeDirectory(), rebuilt);
        const changed = stderr.split('\n').filter((line) => /^\+[^+]/.test(line));

        assert.match(stderr, /^REBUILD FAIL: the code differs from the published image's\n/);
        assert.deepEqual(changed.map((line) => line.match(/content|date|link|mode/)[0]).sort(), [
            'content',
            'date',
            'link',
            'mode',
        ]);
        assert.equal(status, 1);
    });

    for (const [name, answer, message] of [
        [
            'a version that is not published, and says how to publish it',
            `echo 'ERROR: ${PUBLISHED}: not found' >&2; exit 1`,
            `ERROR: ${PUBLISHED}: not found\n` +
                `REBUILD FAIL: ${PUBLISHED} is not published; a run by hand on main publishes it\n`,
        ],
        ["a version it cannot read, with the registry's error", 'echo denied >&2; exit 1', 'denied\n'],
        ["a version without the rebuild's platform", '', `REBUILD FAIL: ${PUBLISHED} has no linux/arm64 image\n`],
    ]) {
        test(`refuses ${name}`, () => {
            const { status, stderr } = check(codeDirectory(), codeDirectory(), { [INSPECT]: answer });

            assert.equal(stderr, message);
            assert.equal(status, 1);
        });
    }

    test('fails if it cannot pull the published image', () => {
        const { status, stderr, commands } = check(codeDirectory(), codeDirectory(), {
            [`docker pull ${PULLED}`]: 'echo denied >&2; exit 1',
            [`docker rmi ${PULLED}`]: 'exit 1',
        });

        assert.equal(stderr, 'denied\n');
        assert.equal(status, 1);
        assert.equal(commands.at(-1), `docker rmi ${PULLED}`);
    });

    test('fails if a copy of the code fails, even after every entry', () => {
        const published = codeDirectory();
        const { status, stderr } = check(published, codeDirectory(), {
            [COPY_PUBLISHED]: `tar -c -C '${published}' izartu; exit 1`,
        });

        assert.equal(stderr, `REBUILD FAIL: cannot list the code in ${PULLED}\n`);
        assert.equal(status, 1);
    });

    test('fails if the listing of the code fails, even after some entries', () => {
        const { status, stderr } = check(codeDirectory(), codeDirectory(), { [RUN_LIST]: 'echo ./content; exit 1' });

        assert.equal(stderr, `REBUILD FAIL: cannot list the code in ${PULLED}\n`);
        assert.equal(status, 1);
    });

    test('refuses an image without code', () => {
        const empty = temporaryDirectory();
        mkdirSync(join(empty, 'izartu'));
        const { status, stderr } = check(empty, empty);

        assert.equal(stderr, `REBUILD FAIL: no code listed in ${PULLED}\n`);
        assert.equal(status, 1);
    });

    test('shows its usage if an image is missing', () => {
        const { status, stderr } = runScript('check-rebuild.sh', [IMAGE, '']);

        assert.match(stderr, /^usage: \S+ IMAGE PUBLISHED, /);
        assert.equal(status, 2);
    });
});
