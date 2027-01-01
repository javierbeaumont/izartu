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
const { appendFileSync, renameSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { describe, test } = require('node:test');

const { repository, runScript } = require('./helpers.js');

const FILES = {
    '.gitignore': '*.log\n/docker/dev/php-8.1\n',
    'docker/dev/mysql-8.4/Dockerfile': 'FROM mysql:8.4\n',
    'docker/dev/mysql-9.7/Dockerfile': 'FROM mysql:9.7\n',
    'docker/dev/node-24/Dockerfile': 'FROM node:24\n',
    'docker/dev/php-8.1/Dockerfile': 'FROM php:8.1\n',
    'docker/dev/php-8.9/Dockerfile': 'FROM php:8.9\n',
    'docker/dev/php-8.10/Dockerfile': 'FROM php:8.10\n',
};

describe('dev-image.sh', () => {
    const run = (root, args, answers, env) => runScript('dev-image.sh', args, answers, { root, env });
    const hash = (root, platform) => run(root, [platform, '--hash']).stdout.trim();
    const inspect = (tag) => `docker image inspect -f '{{index .Config.Labels "izartu.dev"}}' ${tag}`;
    const build = (label, tag, directory) => `docker build --load --label izartu.dev=${label} -t ${tag} ${directory}`;

    test('builds the newest version if its image is missing, and tags it as latest', () => {
        const root = repository('dev-image.sh', FILES);
        const answers = {
            [inspect('izartu-dev-php:8.10')]: 'exit 1',
            [build(hash(root, 'php'), 'izartu-dev-php:8.10', 'docker/dev/php-8.10')]: '',
            'docker tag izartu-dev-php:8.10 izartu-dev-php:latest': '',
        };
        const { status, commands } = run(root, ['php'], answers);

        assert.deepEqual(commands, Object.keys(answers));
        assert.equal(status, 0);
    });

    test('does not build an image that is up to date', () => {
        const root = repository('dev-image.sh', FILES);
        const answers = {
            [inspect('izartu-dev-node:24')]: `echo ${hash(root, 'node')}`,
            'docker tag izartu-dev-node:24 izartu-dev-node:latest': '',
        };
        const { status, stdout, commands } = run(root, ['node'], answers);

        assert.equal(stdout, 'izartu-dev-node:24: up to date\n');
        assert.deepEqual(commands, Object.keys(answers));
        assert.equal(status, 0);
    });

    test('builds an older version if its image is out of date, without tagging it as latest', () => {
        const root = repository('dev-image.sh', FILES);
        const env = { MYSQL_VERSION: '8.4' };
        const label = run(root, ['mysql', '--hash'], {}, env).stdout.trim();
        const answers = {
            [inspect('izartu-dev-mysql:8.4')]: 'echo old',
            [build(label, 'izartu-dev-mysql:8.4', 'docker/dev/mysql-8.4')]: '',
        };
        const { status, commands } = run(root, ['mysql'], answers, env);

        assert.deepEqual(commands, Object.keys(answers));
        assert.equal(status, 0);
    });

    test('prints only the hash if asked for it, without docker', () => {
        const { status, stdout, commands } = run(repository('dev-image.sh', FILES), ['php', '--hash']);

        assert.match(stdout, /^[0-9a-f]{40}\n$/);
        assert.deepEqual(commands, []);
        assert.equal(status, 0);
    });

    test('changes the hash for a new, renamed or changed file and for the script, not for an ignored file', () => {
        const root = repository('dev-image.sh', FILES);
        const path = (name) => join(root, 'docker/dev/php-8.10', name);
        const add = (file) => appendFileSync(file, '# added\n');
        const hashes = [hash(root, 'php')];

        add(path('ignored.log'));
        assert.equal(hash(root, 'php'), hashes[0]);

        for (const change of [
            () => add(path('new.ini')),
            () => renameSync(path('new.ini'), path('new file.ini')),
            () => add(path('new file.ini')),
            () => add(join(root, 'docker/dev-image.sh')),
        ]) {
            change();
            hashes.push(hash(root, 'php'));
        }

        assert.equal(new Set(hashes).size, 5);
    });

    for (const [name, version, message] of [
        ['a version that does not exist', '7.4', 'no docker/dev/php-7.4/Dockerfile'],
        ['a version whose files git ignores', '8.1', 'git lists no files in docker/dev/php-8.1'],
    ]) {
        test(`refuses ${name}`, () => {
            const { status, stderr } = run(repository('dev-image.sh', FILES), ['php'], {}, { PHP_VERSION: version });

            assert.equal(stderr, `${message}\n`);
            assert.equal(status, 1);
        });
    }

    test('gives no hash if it cannot read a file', () => {
        const root = repository('dev-image.sh', { ...FILES, 'docker/dev/php-8.10/extra.ini': '' });
        rmSync(join(root, 'docker/dev/php-8.10/extra.ini'));
        const { status, stdout, stderr } = run(root, ['php', '--hash']);

        assert.match(stderr, /extra\.ini/);
        assert.equal(stdout, '');
        assert.notEqual(status, 0);
    });

    test('shows its usage for an unknown platform or option', () => {
        const root = repository('dev-image.sh', FILES);

        for (const args of [['ruby'], ['php', '--build']]) {
            const { status, stderr } = run(root, args);

            assert.match(stderr, /^usage: \S+ php\|mysql\|node \[--hash\]\n$/);
            assert.equal(status, 2);
        }
    });
});
