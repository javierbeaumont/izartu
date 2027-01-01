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
const { readFileSync } = require('node:fs');
const { describe, test } = require('node:test');

const sboms = require('../../../.github/scripts/sboms.js');
const { fakeCore, fakeExec, inspectCommand, temporaryDirectory } = require('./helpers.js');

describe('sboms', () => {
    // Extracts CONTENTS, SBOMs by architecture, from the indexes a and b; gives the outputs and the files' directory.
    async function run(contents) {
        const directory = temporaryDirectory();
        Object.assign(process.env, { DIGESTS: temporaryDirectory({ a: '', b: '' }), RUNNER_TEMP: directory });

        const core = fakeCore();
        const answers = [
            ['a', 'amd64'],
            ['b', 'arm64'],
        ].flatMap(([digest, architecture]) => {
            const index = `ghcr.io/o/r@sha256:${digest}`;
            const image = { digest: `sha256:${architecture}`, platform: { os: 'linux', architecture } };

            return [
                [inspectCommand(index, 'Manifest'), { stdout: JSON.stringify({ manifests: [image] }) }],
                [inspectCommand(index, 'SBOM.SPDX'), { stdout: JSON.stringify(contents[architecture]) }],
            ];
        });
        const exec = fakeExec(Object.fromEntries(answers));
        await sboms({ context: { repo: { owner: 'o', repo: 'r' } }, core, exec });

        return { directory, outputs: core.outputs };
    }

    test("writes each platform's SBOM and gives its image's digest", async () => {
        const contents = { amd64: { name: 'one' }, arm64: { name: 'other' } };
        const { directory, outputs } = await run(contents);

        assert.deepEqual(outputs, { amd64: 'sha256:amd64', arm64: 'sha256:arm64' });

        for (const architecture of ['amd64', 'arm64']) {
            const sbom = readFileSync(`${directory}/sbom-${architecture}.spdx.json`, 'utf8');
            assert.deepEqual(JSON.parse(sbom), contents[architecture]);
        }
    });

    test('refuses an index without an SBOM', async () => {
        await assert.rejects(run({ amd64: { name: 'one' }, arm64: null }), {
            message: 'ghcr.io/o/r@sha256:b has no SBOM',
        });
    });
});
