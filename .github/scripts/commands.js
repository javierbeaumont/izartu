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

// A command's output, kept out of the log, with its stderr printed; if it fails, an error with its stderr.
async function capture(exec, command, args) {
    const { exitCode, stdout, stderr } = await exec.getExecOutput(command, args, {
        silent: true,
        ignoreReturnCode: true,
    });

    if (exitCode !== 0) {
        throw new Error(`${command} ${args.join(' ')} failed with ${exitCode}: ${stderr.trim()}`);
    }

    process.stderr.write(stderr);

    return stdout;
}

// A field of an image in a registry, as `docker buildx imagetools inspect` reads it.
async function inspect(exec, ref, field) {
    const format = `{{json .${field}}}`;

    return JSON.parse(await capture(exec, 'docker', ['buildx', 'imagetools', 'inspect', ref, '--format', format]));
}

// The platform images a per-platform index lists, beside the attestations, whose platform is `unknown`.
async function platformImages(exec, index) {
    const { manifests } = await inspect(exec, index, 'Manifest');

    return manifests.filter((manifest) => manifest.platform.os !== 'unknown');
}

module.exports = { capture, inspect, platformImages };
