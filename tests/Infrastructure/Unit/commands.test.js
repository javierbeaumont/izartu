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

const {
    capture,
    checkPlatformImages,
    checkTag,
    compareVersions,
    imagePhp,
    inspect,
    newestPhp,
    phpSeries,
    platformConfigs,
} = require('../../../.github/scripts/commands.js');

const REF = 'ghcr.io/o/r:latest';
const INSPECT_IMAGE = `docker buildx imagetools inspect ${REF} --format '{{json .Image}}'`;

// Answers each command in ANSWERS and refuses any other; there, an argument with spaces is quoted and a random query is
// RANDOM. As in @actions/exec, a failure throws unless the options ignore it, and the output goes to the log unless
// they silence it.
function fakeExec(answers) {
    const exec = {
        commands: [],
        log: '',
        getExecOutput: async (tool, args, options = {}) => {
            const quoted = args.map((arg) => (arg.includes(' ') ? `'${arg}'` : arg));
            const command = [tool, ...quoted].join(' ');
            const answer = answers[command.replace(/&_=[0-9a-f]{16}$/, '&_=RANDOM')];

            assert.ok(answer, `unexpected command: ${command}`);

            const { stdout = '', stderr = '', exitCode = 0 } = answer;
            exec.commands.push(command);

            if (!options.silent) {
                exec.log += stdout + stderr;
            }

            if (exitCode !== 0 && !options.ignoreReturnCode) {
                throw new Error(`The process '${tool}' failed with exit code ${exitCode}`);
            }

            return { stdout, stderr, exitCode };
        },
    };

    return exec;
}

function image(labels) {
    return { config: { Labels: labels } };
}

describe('capture', () => {
    test("gives a command's output, out of the log, and prints its stderr", async (t) => {
        const exec = fakeExec({ 'git status --short': { stdout: ' M Makefile\n', stderr: 'warning: slow\n' } });
        const write = t.mock.method(process.stderr, 'write', () => true);

        assert.equal(await capture(exec, 'git', ['status', '--short']), ' M Makefile\n');
        assert.equal(exec.log, '');
        assert.deepEqual(write.mock.calls[0].arguments, ['warning: slow\n']);
    });

    test('fails with the command, its exit code and its stderr', async () => {
        const exec = fakeExec({ 'git status --short': { stderr: 'fatal: not a git repository\n', exitCode: 128 } });

        await assert.rejects(capture(exec, 'git', ['status', '--short']), {
            message: 'git status --short failed with 128: fatal: not a git repository',
        });
    });
});

describe('inspect', () => {
    test("reads an image's field", async () => {
        const exec = fakeExec({ [INSPECT_IMAGE]: { stdout: '{"config":{}}\n' } });

        assert.deepEqual(await inspect(exec, REF, 'Image'), { config: {} });
    });
});

describe('platformConfigs', () => {
    test('gives the only image', () => {
        assert.deepEqual(platformConfigs(REF, image({ a: '1' })), [image({ a: '1' })]);
    });

    test('gives the image of each platform', () => {
        const inspected = { 'linux/amd64': image({ a: '1' }), 'linux/arm64': image({ a: '2' }) };

        assert.deepEqual(platformConfigs(REF, inspected), [image({ a: '1' }), image({ a: '2' })]);
    });

    test('refuses a ref that is not an image', () => {
        for (const inspected of [null, {}]) {
            assert.throws(() => platformConfigs(REF, inspected), { message: `${REF} is not an image` });
        }
    });
});

describe('imagePhp', () => {
    const php = (version) => image({ 'org.izartu.php.version': version });

    test('gives the PHP that every image names', () => {
        assert.equal(imagePhp(REF, [php('8.5.14'), php('8.5.14')]), '8.5.14');
    });

    for (const [name, images, shown] of [
        ['images with different PHPs', [php('8.5.14'), php('8.5.13')], '8.5.14 8.5.13'],
        ['images without labels', [{ config: {} }, {}], 'none'],
    ]) {
        test(`refuses ${name}`, () => {
            assert.throws(() => imagePhp(REF, images), { message: `${REF} has no single PHP version: '${shown}'` });
        });
    }
});

describe('checkPlatformImages', () => {
    const attestation = { digest: 'sha256:att', platform: { os: 'unknown', architecture: 'unknown' } };
    const platformImage = (architecture) => ({
        digest: `sha256:${architecture}`,
        platform: { os: 'linux', architecture },
    });

    // Checks the indexes index-1, index-2..., whose lists are MANIFESTS.
    function check(...manifests) {
        const indexes = manifests.map((_, i) => `index-${i + 1}`);
        const answers = indexes.map((index, i) => [
            `docker buildx imagetools inspect ${index} --format '{{json .Manifest}}'`,
            { stdout: JSON.stringify({ manifests: manifests[i] }) },
        ]);

        return checkPlatformImages(fakeExec(Object.fromEntries(answers)), indexes);
    }

    test("gives each index's image in order, without attestations", async () => {
        assert.deepEqual(await check([platformImage('arm64'), attestation], [attestation, platformImage('amd64')]), [
            { index: 'index-1', digest: 'sha256:arm64', architecture: 'arm64' },
            { index: 'index-2', digest: 'sha256:amd64', architecture: 'amd64' },
        ]);
    });

    test('refuses an index with no image or with two', async () => {
        await assert.rejects(check([attestation]), { message: 'index-1 lists 0 platform images, not one' });
        await assert.rejects(check([platformImage('amd64'), platformImage('arm64')]), {
            message: 'index-1 lists 2 platform images, not one',
        });
    });

    for (const architectures of [['amd64'], ['amd64', 'amd64']]) {
        const shown = architectures.join(' ');

        test(`refuses images for '${shown}'`, async () => {
            await assert.rejects(check(...architectures.map((architecture) => [platformImage(architecture)])), {
                message: `the images are for '${shown}', not amd64 and arm64 once each`,
            });
        });
    }
});

describe('compareVersions', () => {
    test('orders by number', () => {
        assert.ok(compareVersions('8.10.0', '8.9.0') > 0);
        assert.ok(compareVersions('8.5.9', '8.5.14') < 0);
    });

    test('lets the first part that differs decide', () => {
        assert.ok(compareVersions('9.0.1', '8.5.14') > 0);
    });

    test('gives zero for the same version', () => {
        assert.equal(compareVersions('8.5.14', '8.5.14'), 0);
    });
});

describe('phpSeries', () => {
    const command = 'git ls-tree --name-only v1.2.3:docker/dev/';

    test('takes the newest php-X.Y at the commit', async () => {
        const stdout = 'mysql-9.7\nnode-24\nold-php-9.1\nphp-8.10\nphp-8.9\nphp-9.0-rc\n';
        const exec = fakeExec({ [command]: { stdout } });

        assert.equal(await phpSeries(exec, 'v1.2.3'), '8.10');
    });

    test('refuses a commit without a php-X.Y', async () => {
        const exec = fakeExec({ [command]: { stdout: 'mysql-9.7\n' } });

        await assert.rejects(phpSeries(exec, 'v1.2.3'), { message: 'no php-X.Y in docker/dev/ at v1.2.3' });
    });

    test("fails with git's error", async () => {
        const exec = fakeExec({ [command]: { stderr: 'fatal: Not a valid object name\n', exitCode: 128 } });

        await assert.rejects(phpSeries(exec, 'v1.2.3'), /failed with 128: fatal: Not a valid object name$/);
    });
});

describe('newestPhp', () => {
    const SHA256 = '1'.repeat(64);
    const command =
        'curl -fsS --retry 3 --connect-timeout 10 --max-time 30 ' +
        'https://www.php.net/releases/index.php?json&version=8.5&_=RANDOM';

    function release(version) {
        return {
            version,
            source: [
                { filename: `php-${version}.tar.gz`, sha256: '2'.repeat(64) },
                { filename: `php-${version}.tar.xz`, sha256: SHA256 },
            ],
        };
    }

    test("gives the series' newest patch with its tar.xz's sha256", async () => {
        const exec = fakeExec({ [command]: { stdout: JSON.stringify(release('8.5.14')) } });

        assert.deepEqual(await newestPhp(exec, '8.5'), { version: '8.5.14', sha256: SHA256 });
    });

    test('asks with another query each time', async () => {
        const exec = fakeExec({ [command]: { stdout: JSON.stringify(release('8.5.14')) } });
        await newestPhp(exec, '8.5');
        await newestPhp(exec, '8.5');

        assert.notEqual(exec.commands[0], exec.commands[1]);
    });

    test("fails with curl's error", async () => {
        const exec = fakeExec({ [command]: { stderr: 'curl: (22) error: 503\n', exitCode: 22 } });

        await assert.rejects(newestPhp(exec, '8.5'), /failed with 22: curl: \(22\) error: 503$/);
    });

    for (const [name, stdout, message] of [
        ['HTML', '<html>', 'php.net answered no JSON object'],
        ['null', 'null', 'php.net answered no JSON object'],
        ['an answer with an error', '{"error":"Unknown version"}', 'php.net: "Unknown version"'],
        ['a release candidate', release('8.5.0RC1'), "php.net answered no patch of 8.5: '8.5.0RC1'"],
        [
            'a release without its tar.xz',
            { version: '8.5.14', source: [null, { filename: 'php-8.5.13.tar.xz', sha256: SHA256 }] },
            "php.net answered no sha256 of php-8.5.14.tar.xz: ''",
        ],
    ]) {
        test(`refuses ${name}`, async () => {
            const exec = fakeExec({
                [command]: { stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout) },
            });

            await assert.rejects(newestPhp(exec, '8.5'), { message });
        });
    }
});

describe('checkTag', () => {
    const OLD_COMMIT = 'a'.repeat(40);
    const COMMIT = 'b'.repeat(40);
    const SHA256 = '1'.repeat(64);
    const OTHER_SHA256 = '2'.repeat(64);
    const PHP = { version: '8.5.14', sha256: SHA256 };

    const REV_PARSE = 'git rev-parse --verify v1.2.3^{commit}';
    const MERGE_BASE = `git merge-base --is-ancestor ${OLD_COMMIT} ${COMMIT}`;

    // An image published before 1.2.3, with the same PHP; undefined leaves a label out.
    function published(labels = {}) {
        return image({
            'org.opencontainers.image.version': '1.2.2',
            'org.izartu.packaging': OLD_COMMIT,
            'org.izartu.php.version': PHP.version,
            'org.izartu.php.sha256': PHP.sha256,
            ...labels,
        });
    }

    // Checks 1.2.3 against INSPECTED, the published image or images; ANSWERS replace those of the commands.
    function check(inspected, { php = PHP, answers = {} } = {}) {
        const exec = fakeExec({
            [REV_PARSE]: { stdout: `${COMMIT}\n` },
            [INSPECT_IMAGE]: { stdout: JSON.stringify(inspected) },
            [MERGE_BASE]: {},
            ...answers,
        });

        return checkTag(exec, REF, '1.2.3', 'v1.2.3', php);
    }

    test('gives false for an unpublished ref', async () => {
        const answers = { [INSPECT_IMAGE]: { stderr: `ERROR: ${REF}: not found\n`, exitCode: 1 } };

        assert.equal(await check(null, { answers }), false);
    });

    test('passes a newer version', async () => {
        assert.equal(await check({ 'linux/amd64': published(), 'linux/arm64': published() }), true);
    });

    test('passes the same version again', async () => {
        assert.equal(await check(published({ 'org.opencontainers.image.version': '1.2.3' })), true);
    });

    test('passes a newer PHP with another sha256', async () => {
        const php = { version: '8.5.15', sha256: OTHER_SHA256 };

        assert.equal(await check(published(), { php }), true);
    });

    for (const [name, version, php, message] of [
        ['a malformed version', '1.2', PHP, "not a version of izartu: '1.2'"],
        ['a malformed PHP version', '1.2.3', { ...PHP, version: '8.5' }, "not a PHP version: '8.5'"],
        ['a malformed sha256', '1.2.3', { ...PHP, sha256: 'abc' }, "not a sha256 of PHP: 'abc'"],
    ]) {
        test(`refuses ${name} before running a command`, async () => {
            await assert.rejects(checkTag(fakeExec({}), REF, version, 'v1.2.3', php), { message });
        });
    }

    test('refuses a packaging that is not a commit before asking the registry', async () => {
        const exec = fakeExec({ [REV_PARSE]: { stderr: 'fatal: Needed a single revision\n', exitCode: 128 } });

        await assert.rejects(checkTag(exec, REF, '1.2.3', 'v1.2.3', PHP), { message: "not a commit: 'v1.2.3'" });
    });

    test("fails with the registry's error", async () => {
        const answers = { [INSPECT_IMAGE]: { stderr: 'ERROR: ghcr.io/token: not found\n', exitCode: 1 } };

        await assert.rejects(check(null, { answers }), { message: `${REF}: ERROR: ghcr.io/token: not found` });
    });

    test('refuses a ref that is not an image', async () => {
        await assert.rejects(check(null), { message: `${REF} is not an image` });
    });

    for (const [name, inspected, message] of [
        [
            'an image without a version',
            published({ 'org.opencontainers.image.version': undefined }),
            `${REF} has no label org.opencontainers.image.version`,
        ],
        [
            'platforms with different versions',
            { a: published(), b: published({ 'org.opencontainers.image.version': '1.2.1' }) },
            `${REF} has no single version of izartu: '1.2.2 1.2.1'`,
        ],
        [
            'an older version',
            published({ 'org.opencontainers.image.version': '1.10.0' }),
            `izartu 1.2.3 is older than ${REF}'s 1.10.0`,
        ],
        [
            'an older PHP',
            published({ 'org.izartu.php.version': '8.5.15' }),
            `PHP 8.5.14 is older than ${REF}'s 8.5.15`,
        ],
        [
            'the same PHP with another sha256',
            published({ 'org.izartu.php.sha256': OTHER_SHA256 }),
            `${REF}'s PHP 8.5.14 has the sha256 ${OTHER_SHA256}, not ${SHA256}`,
        ],
        [
            "an image without its PHP's sha256, though its PHP is older",
            published({ 'org.izartu.php.version': '8.5.13', 'org.izartu.php.sha256': undefined }),
            `${REF} has no single sha256 of its PHP: 'none'`,
        ],
        [
            'platforms with different packagings',
            { a: published(), b: published({ 'org.izartu.packaging': COMMIT }) },
            `${REF} has no single packaging commit: '${OLD_COMMIT} ${COMMIT}'`,
        ],
    ]) {
        test(`refuses ${name}`, async () => {
            await assert.rejects(check(inspected), { message });
        });
    }

    test("refuses a published packaging outside the given one's history", async () => {
        await assert.rejects(check(published(), { answers: { [MERGE_BASE]: { exitCode: 1 } } }), {
            message: `${REF}'s packaging, ${OLD_COMMIT}, is not in v1.2.3's history`,
        });
    });

    test("fails with git's error on the history", async () => {
        const answers = { [MERGE_BASE]: { stderr: 'fatal: Not a valid commit name\n', exitCode: 128 } };
        const failure = 'git merge-base failed with 128: fatal: Not a valid commit name';

        await assert.rejects(check(published(), { answers }), {
            message: `${REF}'s packaging, ${OLD_COMMIT}: ${failure}`,
        });
    });
});
