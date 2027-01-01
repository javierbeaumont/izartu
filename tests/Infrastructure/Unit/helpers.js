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
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { setImmediate } = require('node:timers/promises');

let pending = false;

// Takes time for the call NAME, and refuses it if the previous one has not ended.
async function takeTime(name) {
    assert.ok(!pending, `${name} did not wait for the previous call`);
    pending = true;
    await setImmediate();
    pending = false;
}

// The `exec` of actions/github-script. Answers each command in ANSWERS, after calling its `run`, if any, with the
// options, and refuses any other; there, an argument with spaces is quoted and a random query is RANDOM. As in
// @actions/exec, a command takes time, a failure throws unless the options ignore it, and the output goes to the log
// unless they silence it.
function fakeExec(answers) {
    const exec = {
        commands: [],
        log: '',
        getExecOutput: async (tool, args, options = {}) => {
            const quoted = args.map((arg) => (arg.includes(' ') ? `'${arg}'` : arg));
            const command = [tool, ...quoted].join(' ');
            const answer = answers[command.replace(/&_=[0-9a-f]{16}$/, '&_=RANDOM')];

            assert.ok(answer, `unexpected command: ${command}`);

            const { stdout = '', stderr = '', exitCode = 0, run = () => {} } = answer;
            await takeTime(command);
            exec.commands.push(command);
            run(options);

            if (!options.silent) {
                exec.log += stdout + stderr;
            }

            if (exitCode !== 0 && !options.ignoreReturnCode) {
                throw new Error(`The process '${tool}' failed with exit code ${exitCode}`);
            }

            return { stdout, stderr, exitCode };
        },
        exec: async (...call) => (await exec.getExecOutput(...call)).exitCode,
    };

    return exec;
}

// The `core` of actions/github-script. Keeps the outputs, the messages and the summary once written.
function fakeCore() {
    let text = '';
    const core = {
        infos: [],
        outputs: {},
        warnings: [],
        written: '',
        setOutput: (name, value) => {
            core.outputs[name] = value;
        },
        info: (message) => core.infos.push(message),
        warning: (message) => core.warnings.push(message),
        summary: {
            addRaw: (added, addEOL = false) => {
                text += addEOL ? `${added}\n` : added;

                return core.summary;
            },
            write: async () => {
                core.written = text;
            },
        },
    };

    return core;
}

// A method of GitHub's API that keeps its name and parameters in CALLS and gives DATA, or throws it if an error.
function fakeMethod(calls, name, data) {
    return async (parameters) => {
        await takeTime(name);
        calls.push([name, parameters]);

        if (data instanceof Error) {
            throw data;
        }

        return { data };
    };
}

// The command that reads the field FIELD of REF in its registry.
function inspectCommand(ref, field) {
    return `docker buildx imagetools inspect ${ref} --format '{{json .${field}}}'`;
}

// The command that asks php.net for the newest patch of PHP SERIES.
function phpNetCommand(series) {
    const url = `https://www.php.net/releases/index.php?json&version=${series}&_=RANDOM`;

    return `curl -fsS --retry 3 --connect-timeout 10 --max-time 30 ${url}`;
}

const directories = [];
process.on('exit', () => directories.forEach((directory) => rmSync(directory, { recursive: true })));

// A directory with FILES, contents by path, until the tests end.
function temporaryDirectory(files = {}) {
    const directory = mkdtempSync(join(tmpdir(), 'izartu-'));
    directories.push(directory);

    for (const [name, content] of Object.entries(files)) {
        const path = join(directory, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
    }

    return directory;
}

module.exports = { fakeCore, fakeExec, fakeMethod, inspectCommand, phpNetCommand, temporaryDirectory };
