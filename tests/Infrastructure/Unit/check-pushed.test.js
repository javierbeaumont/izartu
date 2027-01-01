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

const checkPushed = require('../../../.github/scripts/check-pushed.js');
const { fakeExec, inspectCommand } = require('./helpers.js');

const PUSHED = 'ghcr.io/o/r@sha256:a';

describe('check-pushed', () => {
    // Checks the layers LOCAL of an image against REMOTE, the pushed image.
    function check(local, remote) {
        Object.assign(process.env, { IMAGE: 'izartu', PUSHED });

        return checkPushed({
            exec: fakeExec({
                "docker image inspect --format '{{json .RootFS.Layers}}' izartu": { stdout: JSON.stringify(local) },
                [inspectCommand(PUSHED, 'Image')]: { stdout: JSON.stringify(remote) },
            }),
        });
    }

    test('accepts a pushed image with the same layers', async () => {
        await check(['sha256:1', 'sha256:2'], { rootfs: { diff_ids: ['sha256:1', 'sha256:2'] } });
    });

    for (const [name, local, remote, message] of [
        ['a local image without layers', [], { rootfs: { diff_ids: [] } }, 'izartu has no layers'],
        [
            'a pushed image of several platforms',
            ['sha256:1'],
            { 'linux/amd64': { rootfs: { diff_ids: ['sha256:1'] } } },
            `${PUSHED} is not one platform's image`,
        ],
        [
            'a pushed image with other layers',
            ['sha256:1', 'sha256:2'],
            { rootfs: { diff_ids: ['sha256:1', 'sha256:3'] } },
            `${PUSHED} has other layers than izartu, and stays, untagged, until deleted by hand.\n` +
                `izartu:\nsha256:1\nsha256:2\n${PUSHED}:\nsha256:1\nsha256:3`,
        ],
    ]) {
        test(`refuses ${name}`, async () => {
            await assert.rejects(check(local, remote), { message });
        });
    }
});
