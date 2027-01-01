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
const { execFileSync, spawnSync } = require('node:child_process');
const { chmodSync, copyFileSync, mkdirSync, readdirSync, readFileSync } = require('node:fs');
const { delimiter, join, resolve } = require('node:path');

const { temporaryDirectory } = require('../Unit/helpers.js');

const ROOT = resolve(__dirname, '../../..');

// A repository with docker/SCRIPT and FILES, contents by path, committed unless git ignores them.
function repository(script, files) {
    const root = temporaryDirectory(files);
    const identity = ['-c', 'user.name=t', '-c', 'user.email=t@izartu.test'];
    const git = (...args) => execFileSync('git', ['-C', root, ...identity, ...args]);
    mkdirSync(join(root, 'docker'), { recursive: true });
    copyFileSync(join(ROOT, 'docker', script), join(root, 'docker', script));

    git('init', '--initial-branch=main');
    git('add', '--all');
    git('commit', '--message', 'files');

    return root;
}

// Runs docker/NAME, of the repository ROOT, with ARGS and ENV, and gives its status, output and docker commands.
// Everything it calls is real but docker, which answers each command in ANSWERS with shell code and refuses any other
// (fake-docker.js). It may leave no temporary file.
function runScript(name, args, answers = {}, { root = ROOT, env = {} } = {}) {
    const directory = temporaryDirectory({
        'answers.json': JSON.stringify(answers),
        'bin/docker': `#!/bin/sh\nexec node '${resolve(__dirname, 'fake-docker.js')}' "$@"\n`,
        commands: '',
    });
    chmodSync(join(directory, 'bin/docker'), 0o755);
    const temporary = temporaryDirectory();

    const { error, status, stdout, stderr } = spawnSync(join(root, 'docker', name), args, {
        encoding: 'utf8',
        env: {
            ...process.env,
            ...env,
            FAKE_DOCKER: directory,
            PATH: [join(directory, 'bin'), process.env.PATH].join(delimiter),
            TMPDIR: temporary,
        },
    });

    if (error) {
        throw error;
    }

    const commands = readFileSync(join(directory, 'commands'), 'utf8').split('\n').slice(0, -1);
    const unexpected = commands.filter((command) => command.startsWith('unexpected: '));

    assert.deepEqual(unexpected, []);
    assert.deepEqual(readdirSync(temporary), []);

    return { status, stdout, stderr, commands };
}

module.exports = { repository, runScript, temporaryDirectory };
