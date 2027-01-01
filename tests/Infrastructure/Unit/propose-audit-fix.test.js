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

const proposeAuditFix = require('../../../.github/scripts/propose-audit-fix.js');
const { fakeMethod, temporaryDirectory } = require('./helpers.js');

const repo = { owner: 'o', repo: 'r' };
const branch = 'dependency-audit-fix';
const message = 'build: update the dependencies with known vulnerabilities';

describe('propose-audit-fix', () => {
    // Proposes a composer.lock that makes the tree TREE, on a commit with the tree 'old', and keeps in CALLS what it
    // asks GitHub, whose answer to deleting the branch is DELETED.
    async function propose(calls, tree, deleted) {
        process.chdir(temporaryDirectory({ 'composer.lock': 'the lock' }));

        const git = {
            getCommit: fakeMethod(calls, 'getCommit', { tree: { sha: 'old' } }),
            createTree: fakeMethod(calls, 'createTree', { sha: tree }),
            createCommit: fakeMethod(calls, 'createCommit', { sha: 'commit' }),
            deleteRef: fakeMethod(calls, 'deleteRef', deleted),
            createRef: fakeMethod(calls, 'createRef'),
        };
        const pulls = { create: fakeMethod(calls, 'createPull') };
        const actions = { createWorkflowDispatch: fakeMethod(calls, 'createWorkflowDispatch') };

        await proposeAuditFix({ github: { rest: { git, pulls, actions } }, context: { repo, sha: 'main' } });
    }

    const names = (calls) => calls.map(([name]) => name);
    const failure = (status) => Object.assign(new Error(`GitHub answered ${status}`), { status });

    test('proposes the new lock in a pull request and starts its checks', async () => {
        const calls = [];
        await propose(calls, 'new');

        const lock = { path: 'composer.lock', mode: '100644', type: 'blob', content: 'the lock' };
        assert.deepEqual(calls, [
            ['getCommit', { ...repo, commit_sha: 'main' }],
            ['createTree', { ...repo, base_tree: 'old', tree: [lock] }],
            ['createCommit', { ...repo, message, tree: 'new', parents: ['main'] }],
            ['deleteRef', { ...repo, ref: `heads/${branch}` }],
            ['createRef', { ...repo, ref: `refs/heads/${branch}`, sha: 'commit' }],
            ['createPull', { ...repo, head: branch, base: 'main', title: message }],
            ...['lint-and-static-analysis.yml', 'security-analysis.yml', 'tests.yml'].map((workflow_id) => [
                'createWorkflowDispatch',
                { ...repo, workflow_id, ref: branch },
            ]),
        ]);
    });

    test('proposes nothing if the lock is the same', async () => {
        const calls = [];
        await propose(calls, 'old');

        assert.deepEqual(names(calls), ['getCommit', 'createTree']);
    });

    test('proposes the lock without an earlier branch to delete', async () => {
        const calls = [];
        await propose(calls, 'new', failure(422));

        assert.ok(names(calls).includes('createPull'));
    });

    test('fails if the earlier branch cannot be deleted', async () => {
        const calls = [];

        await assert.rejects(propose(calls, 'new', failure(403)), { message: 'GitHub answered 403' });
        assert.equal(names(calls).at(-1), 'deleteRef');
    });
});
