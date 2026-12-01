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

// The platform image of each per-platform index, as { index, digest, architecture }, beside its attestations, whose
// platform is `unknown`; amd64 and arm64 once each, or it fails: a re-run of one platform's build after the other's
// digest artifact expired would publish the image without that platform.
async function checkPlatformImages(exec, indexes) {
    const images = [];

    for (const index of indexes) {
        const { manifests } = await inspect(exec, index, 'Manifest');
        const indexImages = manifests.filter((manifest) => manifest.platform.os !== 'unknown');

        if (indexImages.length !== 1) {
            throw new Error(`${index} lists ${indexImages.length} platform images, not one`);
        }

        images.push({ index, digest: indexImages[0].digest, architecture: indexImages[0].platform.architecture });
    }

    const architectures = images.map((image) => image.architecture).sort().join(' ');

    if (architectures !== 'amd64 arm64') {
        throw new Error(`the images are for '${architectures}', not amd64 and arm64 once each`);
    }

    return images;
}

module.exports = { capture, checkPlatformImages, inspect };
