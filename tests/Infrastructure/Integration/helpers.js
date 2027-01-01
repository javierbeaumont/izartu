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
const { chmodSync, readdirSync, readFileSync } = require('node:fs');
const { delimiter, join, resolve } = require('node:path');

const { temporaryDirectory } = require('../Unit/helpers.js');

// Runs docker/NAME with ARGS and gives its status, its output and its docker commands. Everything it calls is real but
// docker, which answers each command in ANSWERS with shell code and refuses any other (fake-docker.js). It may leave no
// temporary file.
function runScript(name, args, answers = {}) {
    const directory = temporaryDirectory({
        'answers.json': JSON.stringify(answers),
        'bin/docker': `#!/bin/sh\nexec node '${resolve(__dirname, 'fake-docker.js')}' "$@"\n`,
        commands: '',
    });
    chmodSync(join(directory, 'bin/docker'), 0o755);
    const temporary = temporaryDirectory();

    const { error, status, stdout, stderr } = spawnSync(resolve(__dirname, '../../../docker', name), args, {
        encoding: 'utf8',
        env: {
            ...process.env,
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

module.exports = { runScript, temporaryDirectory };
