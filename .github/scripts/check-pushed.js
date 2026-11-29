//  izartu: web bookmark manager based on tags
//
//  Copyright (C) 2011-2026 Javier Beaumont <javierbeaumont@users.noreply.github.com>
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

// Checks that one platform's image in a registry, PUSHED, has the same layers as a local image, IMAGE, by their diff
// IDs.
const { capture, inspect } = require('./commands.js');

module.exports = async ({ exec }) => {
    const { IMAGE: image, PUSHED: pushed } = process.env;

    const local = JSON.parse(
        await capture(exec, 'docker', ['image', 'inspect', '--format', '{{json .RootFS.Layers}}', image]),
    );
    const remote = (await inspect(exec, pushed, 'Image'))?.rootfs?.diff_ids;

    if (!Array.isArray(local) || local.length === 0) {
        throw new Error(`${image} has no layers`);
    }

    if (!Array.isArray(remote)) {
        throw new Error(`${pushed} is not one platform's image`);
    }

    if (local.join('\n') !== remote.join('\n')) {
        throw new Error(
            `${pushed} has other layers than ${image}, and stays, untagged, until deleted by hand.\n` +
                `${image}:\n${local.join('\n')}\n${pushed}:\n${remote.join('\n')}`,
        );
    }
};
