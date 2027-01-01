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

// The docker of the tests, which runScript puts first in the PATH: runs the shell code that FAKE_DOCKER/answers.json
// has for the command, with the command's arguments, and adds the command to FAKE_DOCKER/commands. In both, an argument
// with spaces is quoted, one of several lines is SCRIPT, a temporary path is TMP and a process id in a tag is PID.
const { spawnSync } = require('node:child_process');
const { appendFileSync, readFileSync } = require('node:fs');

const { FAKE_DOCKER: directory } = process.env;
const args = process.argv.slice(2);
const shown = args
    .map((arg) => (arg.includes('\n') ? 'SCRIPT' : arg.includes(' ') ? `'${arg}'` : arg))
    .map((arg) => arg.replace(/\/\S*\/tmp\.\w+/, 'TMP').replace(/:\d+-/, ':PID-'));
const command = ['docker', ...shown].join(' ');
const code = JSON.parse(readFileSync(`${directory}/answers.json`, 'utf8'))[command];

appendFileSync(`${directory}/commands`, `${code === undefined ? 'unexpected: ' : ''}${command}\n`);

process.exitCode =
    code === undefined ? 125 : (spawnSync('sh', ['-c', code, 'docker', ...args], { stdio: 'inherit' }).status ?? 1);
