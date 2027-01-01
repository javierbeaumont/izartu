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

const tagImage = require('../../../.github/scripts/tag-image.js');
const { fakeCore, fakeExec, inspectCommand, temporaryDirectory } = require('./helpers.js');

const INDEXES = ['ghcr.io/o/r@sha256:a', 'ghcr.io/o/r@sha256:b'];
const CREATE =
    "docker buildx imagetools create --annotation 'index:org.opencontainers.image.description=A manager' " +
    '--annotation index:org.opencontainers.image.licenses=AGPL ' +
    '--tag docker.io/o/r:1.2.3 --tag ghcr.io/o/r:1.2.3 --tag docker.io/o/r:latest --tag ghcr.io/o/r:latest ' +
    INDEXES.join(' ');

describe('tag-image', () => {
    // Tags the image made of the indexes a and b, with LABELS, and gives the commands and the outputs.
    async function run(labels) {
        Object.assign(process.env, { DIGESTS: temporaryDirectory({ b: '', a: '' }), TAGS: '1.2.3 latest' });

        const core = fakeCore();
        const manifest = (architecture) => ({
            stdout: JSON.stringify({ manifests: [{ digest: 'sha256:c', platform: { os: 'linux', architecture } }] }),
        });
        const exec = fakeExec({
            [inspectCommand(INDEXES[0], 'Manifest')]: manifest('amd64'),
            [inspectCommand(INDEXES[1], 'Manifest')]: manifest('arm64'),
            [inspectCommand(INDEXES[0], 'Image')]: { stdout: JSON.stringify({ config: { Labels: labels } }) },
            [CREATE]: {},
            [inspectCommand('ghcr.io/o/r:1.2.3', 'Manifest')]: { stdout: '{"digest":"sha256:tagged"}' },
        });
        await tagImage({ context: { repo: { owner: 'o', repo: 'r' } }, core, exec });

        return { commands: exec.commands, outputs: core.outputs };
    }

    test('tags the image of both platforms on both registries, annotated, and gives its digest', async () => {
        const { commands, outputs } = await run({
            'org.opencontainers.image.description': 'A manager',
            'org.opencontainers.image.licenses': 'AGPL',
        });

        assert.deepEqual(commands, [
            ...INDEXES.map((index) => inspectCommand(index, 'Manifest')),
            inspectCommand(INDEXES[0], 'Image'),
            CREATE,
            inspectCommand('ghcr.io/o/r:1.2.3', 'Manifest'),
        ]);
        assert.deepEqual(outputs, { digest: 'sha256:tagged' });
    });

    test('refuses an image without a label to annotate', async () => {
        await assert.rejects(run({ 'org.opencontainers.image.description': 'A manager' }), {
            message: `${INDEXES[0]} has no label org.opencontainers.image.licenses`,
        });
    });
});
