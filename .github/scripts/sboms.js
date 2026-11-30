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

// Extracts the SBOM of the platform image in each per-platform index whose digest names a file in DIGESTS, to
// RUNNER_TEMP/sbom-<arch>.spdx.json, and outputs the image's digest as <arch>, to sign the SBOM on that image: buildx's
// attestations are unsigned.
const { readdirSync, writeFileSync } = require('node:fs');
const { inspect, platformImages } = require('./commands.js');

module.exports = async ({ context, core, exec }) => {
    const { DIGESTS, RUNNER_TEMP } = process.env;
    const repository = `${context.repo.owner}/${context.repo.repo}`;
    const architectures = [];

    for (const digest of readdirSync(DIGESTS)) {
        const index = `ghcr.io/${repository}@sha256:${digest}`;
        const images = await platformImages(exec, index);

        if (images.length !== 1) {
            throw new Error(`${index} lists ${images.length} platform images, not one`);
        }

        const [{ digest: image, platform }] = images;
        const sbom = await inspect(exec, index, 'SBOM.SPDX');

        writeFileSync(`${RUNNER_TEMP}/sbom-${platform.architecture}.spdx.json`, JSON.stringify(sbom));
        core.setOutput(platform.architecture, image);
        architectures.push(platform.architecture);
    }

    // A re-run of one platform's build after the other's digest artifact expired would publish the image without that
    // platform.
    if (architectures.sort().join(' ') !== 'amd64 arm64') {
        throw new Error(`the digests are for '${architectures.join(' ')}', not amd64 and arm64 once each`);
    }
};
