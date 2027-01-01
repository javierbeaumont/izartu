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

const dockerHubLogin = require('../../../.github/scripts/docker-hub-login.js');
const { fakeCore, fakeExec } = require('./helpers.js');

const AUTH = 'https://auth.docker.io/token?service=registry.docker.io&scope=repository:ratelimitpreview/test:pull';
const MANIFEST = 'https://registry-1.docker.io/v2/ratelimitpreview/test/manifests/latest';
const BASIC = `Basic ${Buffer.from('user:secret').toString('base64')}`;
const LOGIN = 'docker login --username user --password-stdin';

// Docker Hub's answers to an account and to an IP, each with its pulls left or its failure; one that stalls fails when
// the request's signal aborts.
function fakeFetch(account, ip) {
    return async (url, { method = 'GET', headers = {}, signal }) => {
        assert.ok(signal, `${url} has no time limit`);
        signal.throwIfAborted();

        if (url === AUTH) {
            assert.ok([undefined, BASIC].includes(headers.authorization));
            const { auth = 200, code } = headers.authorization ? account : ip;

            if (code) {
                throw new TypeError('fetch failed', { cause: Object.assign(new Error(), { code }) });
            }

            return new Response(JSON.stringify({ token: headers.authorization ? 'account' : 'ip' }), { status: auth });
        }

        assert.deepEqual([method, url], ['HEAD', MANIFEST]);
        assert.ok(['Bearer account', 'Bearer ip'].includes(headers.authorization));
        const { left, stalls, status = 200 } = headers.authorization === 'Bearer account' ? account : ip;

        if (stalls) {
            await new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason));
            });
        }

        const limit = left === undefined ? {} : { 'ratelimit-remaining': `${left};w=21600` };

        return new Response(null, { status, headers: limit });
    };
}

describe('docker-hub-login', () => {
    // Runs the script, and gives the passwords it logs in with and its warnings.
    async function run(t, { account, ip = { left: 100 }, exitCode = 0, token = 'secret' }) {
        Object.assign(process.env, { DOCKERHUB_TOKEN: token, DOCKERHUB_USERNAME: 'user' });
        t.mock.method(globalThis, 'fetch', fakeFetch(account, ip));

        const core = fakeCore();
        const logins = [];
        const exec = fakeExec({ [LOGIN]: { run: ({ input }) => logins.push(input.toString()), exitCode } });
        await dockerHubLogin({ core, exec });

        return { logins, warnings: core.warnings };
    }

    for (const [name, limits] of [
        ['with enough pulls left for a push', { account: { left: 42 } }],
        ['with few pulls left, if the IP has no more', { account: { left: 10 }, ip: { left: 10 } }],
    ]) {
        test(`logs in ${name}`, async (t) => {
            assert.deepEqual(await run(t, limits), { logins: ['secret'], warnings: [] });
        });
    }

    for (const [name, limits] of [
        ['without a token', { token: '' }],
        ['with few pulls left, if the IP has more', { account: { left: 41 }, ip: { left: 42 } }],
        ['with few pulls left, if the IP has no limit', { account: { left: 41 }, ip: {} }],
        ['with no pulls left, if the IP has some', { account: { status: 429 }, ip: { left: 1 } }],
    ]) {
        test(`stays anonymous ${name}`, async (t) => {
            assert.deepEqual(await run(t, limits), { logins: [], warnings: [] });
        });
    }

    for (const [name, limits, error] of [
        ['Docker Hub cannot be reached', { account: { code: 'ECONNREFUSED' } }, 'fetch failed (ECONNREFUSED)'],
        ['auth.docker.io fails', { account: { auth: 401 } }, 'auth.docker.io answered 401'],
        ['registry-1.docker.io fails', { account: { status: 500 } }, 'registry-1.docker.io answered 500'],
        [
            "the IP's limit cannot be read, even with no pulls left",
            { account: { status: 429 }, ip: { status: 500 } },
            'registry-1.docker.io answered 500',
        ],
        [
            'the limit is not a number',
            { account: { left: 'none' } },
            "registry-1.docker.io gave ratelimit-remaining 'none;w=21600'",
        ],
        ['Docker Hub stalls for 10 seconds', { account: { stalls: true } }, 'timed out after 10000 ms'],
    ]) {
        test(`warns and logs in if ${name}`, async (t) => {
            t.mock.method(AbortSignal, 'timeout', (delay) => {
                const controller = new AbortController();
                setImmediate(() => controller.abort(new Error(`timed out after ${delay} ms`)));

                return controller.signal;
            });

            assert.deepEqual(await run(t, limits), {
                logins: ['secret'],
                warnings: [`Docker Hub's pull limits could not be read: ${error}.`],
            });
        });
    }

    test('warns if the login fails', async (t) => {
        assert.deepEqual(await run(t, { account: { left: 42 }, exitCode: 1 }), {
            logins: ['secret'],
            warnings: ['The Docker Hub login failed; pulls are anonymous.'],
        });
    });
});
