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
const { utimesSync } = require('node:fs');
const { join } = require('node:path');
const { describe, test } = require('node:test');

const { runScript, temporaryDirectory } = require('./helpers.js');

const TAG = 'izartu-check-layers:PID';
const REMOVE = `docker rmi -f ${TAG}-a ${TAG}-b`;

// Removes /tmp/layer, which in the script goes with the listing's container.
const LIST = '[ ! -e /tmp/layer ] || exit 1; sh -c "$7"; status=$?; rm -f /tmp/layer; exit $status';

// A saved image with LAYERS, by name, each a tar of one file with its content and date, made with OPTIONS.
function savedImage(layers, ...options) {
    const directory = temporaryDirectory({
        'manifest.json': JSON.stringify([{ Config: 'config', Layers: Object.keys(layers) }]),
    });

    for (const [name, { file, content, date }] of Object.entries(layers)) {
        const files = temporaryDirectory({ [file]: content });
        utimesSync(join(files, file), new Date(date), new Date(date));
        execFileSync('tar', ['-c', ...options, '-f', join(directory, name), '-C', files, file]);
    }

    return directory;
}

describe('check-layers.sh', () => {
    // Compares two builds, saved in the directories A and B, whose layers have DIGESTS.
    function check(a, b, digests) {
        const answers = { [`docker run --rm -i ${TAG}-a sh -c SCRIPT`]: LIST, [REMOVE]: '' };

        for (const [build, directory] of Object.entries({ a, b })) {
            const image = `${TAG}-${build}`;
            const options = '--load --target system --no-cache-filter system';
            const php = '--build-arg PHP_SHA256 --build-arg PHP_SOURCE_VERSION';
            const inspect = `docker image inspect --format '{{range .RootFS.Layers}}{{println .}}{{end}}' ${image}`;
            answers[`docker build ${options} ${php} -t ${image} .`] = '';
            answers[inspect] = `printf '%s\\n' ${digests[build].join(' ')}`;
            answers[`docker save ${image}`] = `tar -c -C '${directory}' .`;
        }

        return runScript('check-layers.sh', [], answers);
    }

    const base = { file: 'base', content: 'base', date: '2026-01-01T00:00:00Z' };
    const added = { file: 'added', content: 'one', date: '2026-01-01T00:00:00Z' };

    test('accepts the same layers, and removes both images', () => {
        const { status, stdout, commands } = check('', '', { a: ['1', '2'], b: ['1', '2'] });

        assert.equal(stdout, 'LAYERS OK\n');
        assert.equal(commands.filter((command) => command.startsWith('docker build ')).length, 2);
        assert.equal(commands.at(-1), REMOVE);
        assert.equal(status, 0);
    });

    test('refuses a layer that differs, and shows the entries that do', () => {
        const { status, stderr } = check(
            savedImage({ base, added }),
            savedImage({ base, added: { ...added, date: '2026-01-02T00:00:00Z' } }),
            { a: ['1', '2'], b: ['1', '3'] },
        );

        assert.match(
            stderr,
            /^LAYERS FAIL: .*\nLayer 2:\n1c1\n< .* 2026-01-01 00:00 added\n---\n> .* 2026-01-02 00:00 added\n$/,
        );
        assert.equal(status, 1);
    });

    test("says that a file's contents differ if the entries and dates are the same", () => {
        const { status, stderr } = check(
            savedImage({ base, added }, '-z'),
            savedImage({ base, added: { ...added, content: 'two' } }, '-z'),
            { a: ['1', '2'], b: ['1', '3'] },
        );

        assert.match(stderr, /^LAYERS FAIL: .*\nLayer 2:\n {2}the same entries and dates: a file's contents differ\n$/);
        assert.equal(status, 1);
    });
});
