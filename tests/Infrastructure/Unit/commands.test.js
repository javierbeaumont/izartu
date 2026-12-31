//  izartu: web bookmark manager based on tags
//
//  Copyright (C) 2011-2026 Javier Beaumont <noreply@javier.beaumont.eus>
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

const { compareVersions, phpSeries } = require('../../../.github/scripts/commands.js');

// As in @actions/exec, a failure throws unless the options ignore it.
function fakeExec(command, { stdout = '', stderr = '', exitCode = 0 }) {
    return {
        getExecOutput: async (tool, args, options = {}) => {
            assert.equal([tool, ...args].join(' '), command);

            if (exitCode !== 0 && !options.ignoreReturnCode) {
                throw new Error(`The process '${tool}' failed with exit code ${exitCode}`);
            }

            return { stdout, stderr, exitCode };
        },
    };
}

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
        const exec = fakeExec(command, { stdout: 'mysql-9.7\nnode-24\nphp-8.10\nphp-8.9\n' });

        assert.equal(await phpSeries(exec, 'v1.2.3'), '8.10');
    });

    test('refuses a commit without a php-X.Y', async () => {
        const exec = fakeExec(command, { stdout: 'mysql-9.7\n' });

        await assert.rejects(phpSeries(exec, 'v1.2.3'), /^Error: no php-X\.Y in docker\/dev\/ at v1\.2\.3$/);
    });

    test("fails with git's error", async () => {
        const exec = fakeExec(command, { stderr: 'fatal: Not a valid object name\n', exitCode: 128 });

        await assert.rejects(phpSeries(exec, 'v1.2.3'), /failed with 128: fatal: Not a valid object name$/);
    });
});
