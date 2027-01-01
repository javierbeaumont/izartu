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
const { setImmediate } = require('node:timers/promises');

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
            await setImmediate();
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

// The `core` of actions/github-script. Keeps the outputs and the warnings.
function fakeCore() {
    const core = {
        outputs: {},
        warnings: [],
        setOutput: (name, value) => {
            core.outputs[name] = value;
        },
        info: () => {},
        warning: (message) => core.warnings.push(message),
        summary: { addRaw: () => core.summary, write: async () => {} },
    };

    return core;
}

module.exports = { fakeCore, fakeExec };
