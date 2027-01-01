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
const { spawnSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { describe, test } = require('node:test');
const { setImmediate } = require('node:timers/promises');

const { create, published, stage } = require('../../../.github/scripts/github-release.js');
const { fakeCore, fakeExec } = require('./fakes.js');

const context = { repo: { owner: 'o', repo: 'r' } };

process.env.TAG = 'v1.2.3';
process.env.VERSION = '1.2.3';

let pending = false;

// A method of GitHub's API that keeps its name and parameters in CALLS and gives DATA. It refuses to start before the
// previous call ends.
function fakeMethod(calls, name, data) {
    return async (parameters) => {
        assert.ok(!pending, `${name} did not wait for the previous call`);
        pending = true;
        await setImmediate();
        pending = false;
        calls.push([name, parameters]);

        return { data };
    };
}

function temporaryDirectory() {
    return mkdtempSync(join(tmpdir(), 'github-release-'));
}

describe('published', () => {
    // Whether v1.2.3 is published in a repository with RELEASES, the calls to delete a release, and the warnings.
    async function check(releases) {
        const calls = [];
        const core = fakeCore();
        const repos = { deleteRelease: fakeMethod(calls, 'deleteRelease'), listReleases: () => {} };
        const paginate = async (method, parameters) => {
            assert.equal(method, repos.listReleases);
            assert.deepEqual(parameters, { owner: 'o', repo: 'r', per_page: 100 });

            return releases;
        };

        const answer = await published({ github: { paginate, rest: { repos } }, context, core });

        return { answer, calls, warnings: core.warnings };
    }

    test('gives true for a tag with a published release', async () => {
        const releases = [{ id: 1, tag_name: 'v1.2.3', draft: false }];

        assert.deepEqual(await check(releases), { answer: true, calls: [], warnings: [] });
    });

    test('gives false for a tag without a release', async () => {
        const releases = [{ id: 1, tag_name: 'v1.2.2', draft: false }];

        assert.deepEqual(await check(releases), { answer: false, calls: [], warnings: [] });
    });

    test("deletes only the tag's draft, and gives false", async () => {
        const releases = [
            { id: 1, tag_name: 'v1.3.0', draft: true },
            { id: 2, tag_name: 'v1.2.3', draft: true },
        ];

        assert.deepEqual(await check(releases), {
            answer: false,
            calls: [['deleteRelease', { ...context.repo, release_id: 2 }]],
            warnings: ["v1.2.3's release is a draft a run did not finish: deleted, to be created again"],
        });
    });
});

describe('stage', () => {
    test('stages the source archive, the Compose file and their checksums', async () => {
        const release = temporaryDirectory();
        const dist = join(temporaryDirectory(), 'dist');
        mkdirSync(join(release, 'docker'));
        writeFileSync(join(release, 'docker/compose.yaml'), 'services:\n');
        Object.assign(process.env, { DIST: dist, RELEASE: release });

        const archive = `${dist}/izartu-1.2.3.tar.gz`;
        const command = `git -C ${release} archive --format=tar.gz --prefix=izartu-1.2.3/ --output=${archive} HEAD`;
        await stage({ exec: fakeExec({ [command]: { run: () => writeFileSync(archive, 'the archive') } }) });

        const check = spawnSync('sha256sum', ['--check', 'checksums.txt'], { cwd: dist, encoding: 'utf8' });
        assert.equal(check.stdout, 'compose.yaml: OK\nizartu-1.2.3.tar.gz: OK\n');
        assert.equal(readFileSync(join(dist, 'compose.yaml'), 'utf8'), 'services:\n');
        assert.deepEqual(readdirSync(dist).sort(), ['checksums.txt', 'compose.yaml', 'izartu-1.2.3.tar.gz']);
    });
});

describe('create', () => {
    // Creates v1.2.3's release from a DIST with two files, and keeps in CALLS what it asks GitHub.
    async function run(calls, getRef = fakeMethod(calls, 'getRef')) {
        const dist = temporaryDirectory();
        writeFileSync(join(dist, 'checksums.txt'), 'sums');
        writeFileSync(join(dist, 'compose.yaml'), 'services');
        Object.assign(process.env, { DIST: dist, RELEASE: '/release' });

        const message = (part) => `git -C /release tag --list --format=%(contents:${part}) v1.2.3`;
        const exec = fakeExec({
            [message('subject')]: { stdout: 'izartu 1.2.3\n' },
            [message('body')]: { stdout: 'The notes.\n\n' },
        });
        const repos = {
            createRelease: fakeMethod(calls, 'createRelease', { id: 7 }),
            updateRelease: fakeMethod(calls, 'updateRelease'),
            uploadReleaseAsset: fakeMethod(calls, 'uploadReleaseAsset'),
        };

        await create({ github: { rest: { git: { getRef }, repos } }, context, exec });
    }

    test('publishes the draft once it has every file', async () => {
        const calls = [];
        await run(calls);

        const asset = (name, content) => [
            'uploadReleaseAsset',
            {
                ...context.repo,
                release_id: 7,
                name,
                data: Buffer.from(content),
                headers: { 'content-type': 'application/octet-stream', 'content-length': content.length },
            },
        ];
        assert.deepEqual(calls, [
            ['getRef', { ...context.repo, ref: 'tags/v1.2.3' }],
            [
                'createRelease',
                { ...context.repo, tag_name: 'v1.2.3', name: 'izartu 1.2.3', body: 'The notes.', draft: true },
            ],
            asset('checksums.txt', 'sums'),
            asset('compose.yaml', 'services'),
            ['updateRelease', { ...context.repo, release_id: 7, draft: false }],
        ]);
    });

    test('creates nothing without the tag on GitHub', async () => {
        const calls = [];
        const getRef = async () => {
            throw new Error('Not Found');
        };

        await assert.rejects(run(calls, getRef), { message: 'Not Found' });
        assert.deepEqual(calls, []);
    });
});
