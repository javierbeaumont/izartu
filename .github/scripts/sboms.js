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

// Extracts the SBOM of the platform image in each per-platform index whose digest names a file in DIGESTS, to
// RUNNER_TEMP/sbom-<arch>.spdx.json, and outputs the image's digest as <arch>, to sign the SBOM on that image: buildx's
// attestations are unsigned.
const { readdirSync, writeFileSync } = require('node:fs');
const { checkPlatformImages, inspect } = require('./commands.js');

module.exports = async ({ context, core, exec }) => {
    const { DIGESTS, RUNNER_TEMP } = process.env;
    const repository = `${context.repo.owner}/${context.repo.repo}`;
    const indexes = readdirSync(DIGESTS).map((digest) => `ghcr.io/${repository}@sha256:${digest}`);

    for (const { index, digest, architecture } of await checkPlatformImages(exec, indexes)) {
        const sbom = await inspect(exec, index, 'SBOM.SPDX');

        if (!sbom) {
            throw new Error(`${index} has no SBOM`);
        }

        writeFileSync(`${RUNNER_TEMP}/sbom-${architecture}.spdx.json`, JSON.stringify(sbom));
        core.setOutput(architecture, digest);
    }
};
