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

const deletePlatformIndexes = require('../../../.github/scripts/delete-platform-indexes.js');
const { fakeCore, fakeMethod, temporaryDirectory } = require('./helpers.js');

const PACKAGE = { package_type: 'container', package_name: 'r', username: 'o' };

describe('delete-platform-indexes', () => {
    // Deletes the indexes a and b, on the run's attempt ATTEMPT, from a GHCR with VERSIONS, ids by digest; keeps the
    // deletions in CALLS, and gives the warnings.
    async function run(calls, versions, attempt) {
        Object.assign(process.env, { DIGESTS: temporaryDirectory({ a: '', b: '' }), GITHUB_RUN_ATTEMPT: attempt });

        const core = fakeCore();
        const packages = {
            deletePackageVersionForUser: fakeMethod(calls, 'delete'),
            getAllPackageVersionsForPackageOwnedByUser: () => {},
        };
        const paginate = async (method, parameters) => {
            assert.equal(method, packages.getAllPackageVersionsForPackageOwnedByUser);
            assert.deepEqual(parameters, { ...PACKAGE, per_page: 100 });

            return Object.entries(versions).map(([digest, id]) => ({ id, name: `sha256:${digest}` }));
        };
        const context = { repo: { owner: 'o', repo: 'r' } };
        await deletePlatformIndexes({ github: { paginate, rest: { packages } }, context, core });

        return core.warnings;
    }

    const deletion = (id) => ['delete', { ...PACKAGE, package_version_id: id }];

    test("deletes only the digests' versions", async () => {
        const calls = [];

        assert.deepEqual(await run(calls, { c: 3, b: 2, a: 1 }, '1'), []);
        assert.deepEqual(calls, [deletion(1), deletion(2)]);
    });

    test('fails, on the first run, if GHCR has no version of a digest', async () => {
        await assert.rejects(run([], { b: 2 }, '1'), { message: 'GHCR has no version sha256:a' });
    });

    test('warns, on a re-run, of a version already deleted, and deletes the rest', async () => {
        const calls = [];

        assert.deepEqual(await run(calls, { b: 2 }, '2'), ['GHCR has no version sha256:a: already deleted']);
        assert.deepEqual(calls, [deletion(2)]);
    });
});
