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

const resolveRelease = require('../../../.github/scripts/resolve-release.js');
const { fakeCore, fakeExec } = require('./fakes.js');

const COMMIT = 'a'.repeat(40);
const MAIN = 'b'.repeat(40);
const SHA256 = '1'.repeat(64);

const PUSH = { eventName: 'push', ref: 'refs/tags/v1.2.3', sha: COMMIT };
const SCHEDULE = { eventName: 'schedule', ref: 'refs/heads/main', sha: MAIN };
const BY_HAND = { ...SCHEDULE, eventName: 'workflow_dispatch' };

const TAGS = 'git tag --list v* --sort=-version:refname';
const TAG_COMMIT = 'git rev-parse refs/tags/v1.2.3^{commit}';
const TAG_TYPE = 'git cat-file -t refs/tags/v1.2.3';
const COMPOSE = 'git show refs/tags/v1.2.3:docker/compose.yaml';

const PHP_NET = 'https://www.php.net/releases/index.php?json&version=8.5&_=RANDOM';

const inspect = (tag) => `docker buildx imagetools inspect ghcr.io/o/r:${tag} --format '{{json .Image}}'`;

function image(version) {
    const labels = {
        'org.opencontainers.image.version': version,
        'org.izartu.packaging': COMMIT,
        'org.izartu.php.version': '8.5.14',
        'org.izartu.php.sha256': SHA256,
    };

    return { stdout: JSON.stringify({ config: { Labels: labels } }) };
}

// Resolves EVENT's release with main at PACKAGING, v1.2.3 as the newest release, and 1.2 and latest at 1.2.2; ANSWERS
// replace those of the commands.
async function resolve(event, packaging, answers = {}) {
    const core = fakeCore();
    const php = { version: '8.5.14', source: [{ filename: 'php-8.5.14.tar.xz', sha256: SHA256 }] };
    const exec = fakeExec({
        [TAGS]: { stdout: 'v1.2.3\nv1.2.2\n' },
        'git rev-parse origin/main': event.eventName === 'push' ? { stdout: `${packaging}\n` } : undefined,
        [`git merge-base --is-ancestor refs/tags/v1.2.3 ${packaging}`]: {},
        [TAG_COMMIT]: { stdout: `${COMMIT}\n` },
        [TAG_TYPE]: { stdout: 'tag\n' },
        [COMPOSE]: { stdout: 'services:\n  app:\n    image: javierbeaumont/izartu:1.2\n  db:\n    image: mysql:9.7\n' },
        [`git ls-tree --name-only ${packaging}:docker/dev/`]: { stdout: 'mysql-9.7\nphp-8.5\n' },
        [`curl -fsS --retry 3 --connect-timeout 10 --max-time 30 ${PHP_NET}`]: { stdout: JSON.stringify(php) },
        [`git rev-parse --verify ${packaging}^{commit}`]: { stdout: `${packaging}\n` },
        [`git merge-base --is-ancestor ${COMMIT} ${packaging}`]: {},
        [inspect('1.2.3')]: { stderr: 'ERROR: ghcr.io/o/r:1.2.3: not found\n', exitCode: 1 },
        [inspect('1.2')]: image('1.2.2'),
        [inspect('latest')]: image('1.2.2'),
        ...answers,
    });

    await resolveRelease({ context: { ...event, repo: { owner: 'o', repo: 'r' } }, core, exec });

    return core.outputs;
}

describe('resolve-release', () => {
    const outputs = {
        commit: COMMIT,
        'php-sha256': SHA256,
        'php-version': '8.5.14',
        tag: 'v1.2.3',
        tags: '1.2.3 1.2 latest',
        version: '1.2.3',
    };

    test('publishes the pushed tag, with its own packaging', async () => {
        assert.deepEqual(await resolve(PUSH, COMMIT), { ...outputs, packaging: COMMIT, published: false });
    });

    test("rebuilds the newest release with main's packaging, skipping a tag that is not a release", async () => {
        const answers = { [TAGS]: { stdout: 'v2.0.0-rc.1\nv1.2.3\nv1.2.2\n' }, [inspect('1.2.3')]: image('1.2.3') };

        assert.deepEqual(await resolve(SCHEDULE, MAIN, answers), { ...outputs, packaging: MAIN, published: true });
    });

    test("publishes by hand, with main's packaging, the release its tag's run did not publish", async () => {
        assert.deepEqual(await resolve(BY_HAND, MAIN), { ...outputs, packaging: MAIN, published: false });
    });

    for (const [name, event, packaging, answers, message] of [
        [
            'to publish without a release tag',
            SCHEDULE,
            MAIN,
            { [TAGS]: { stdout: 'v1.2\n' } },
            'refusing to publish: no release tag vMAJOR.MINOR.PATCH',
        ],
        [
            'to run on a branch other than main',
            { ...BY_HAND, ref: 'refs/heads/topic' },
            MAIN,
            {},
            'refusing to run on refs/heads/topic: run it on main, whose packaging it takes',
        ],
        [
            'a pushed tag that is not a release',
            { ...PUSH, ref: 'refs/tags/v1.2.3-rc.1' },
            COMMIT,
            {},
            "refusing to publish tag 'v1.2.3-rc.1': not vMAJOR.MINOR.PATCH",
        ],
        [
            'a pushed tag that is not the newest release',
            { ...PUSH, ref: 'refs/tags/v1.2.2' },
            COMMIT,
            {},
            'refusing to publish tag v1.2.2: only the latest release, v1.2.3, is maintained',
        ],
        [
            'a tag whose commit main lacks',
            PUSH,
            MAIN,
            { [`git merge-base --is-ancestor refs/tags/v1.2.3 ${MAIN}`]: { exitCode: 1 } },
            'refusing to publish tag v1.2.3: main does not have its commit; push main, then run by hand',
        ],
        [
            'a pushed tag whose commit main has moved past',
            PUSH,
            MAIN,
            {},
            'refusing to publish tag v1.2.3: main has moved past its commit; run by hand on main',
        ],
        [
            'a tag that is not annotated',
            PUSH,
            COMMIT,
            { [TAG_TYPE]: { stdout: 'commit\n' } },
            "refusing to publish tag v1.2.3: not annotated; its message is the release's title and notes",
        ],
        [
            'a tag whose Compose file names another version',
            PUSH,
            COMMIT,
            { [COMPOSE]: { stdout: '    image: javierbeaumont/izartu:1.1\n' } },
            "v1.2.3's docker/compose.yaml names the image 1.1, not 1.2",
        ],
        [
            'to move latest back',
            PUSH,
            COMMIT,
            { [inspect('latest')]: image('1.3.0') },
            "izartu 1.2.3 is older than ghcr.io/o/r:latest's 1.3.0",
        ],
    ]) {
        test(`refuses ${name}`, async () => {
            await assert.rejects(resolve(event, packaging, answers), { message });
        });
    }

    test("fails with git's error on the history", async () => {
        const command = `git merge-base --is-ancestor refs/tags/v1.2.3 ${MAIN}`;
        const answers = { [command]: { stderr: 'fatal: Not a valid commit name\n', exitCode: 128 } };

        await assert.rejects(resolve(SCHEDULE, MAIN, answers), {
            message: "v1.2.3's commit: git merge-base failed with 128: fatal: Not a valid commit name",
        });
    });
});
