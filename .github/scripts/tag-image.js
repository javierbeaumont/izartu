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

// Tags on Docker Hub and GHCR, as each of TAGS, the image made of the per-platform indexes whose digests name the files
// in DIGESTS, with the index annotated with DESCRIPTION and LICENSES. Docker Hub gets a copy of GHCR's.
const { readdirSync } = require('node:fs');
const { inspect, platformImages } = require('./commands.js');

module.exports = async ({ context, core, exec }) => {
    const { DESCRIPTION, DIGESTS, LICENSES, TAGS } = process.env;
    const repository = `${context.repo.owner}/${context.repo.repo}`;
    const indexes = readdirSync(DIGESTS).sort().map((digest) => `ghcr.io/${repository}@sha256:${digest}`);

    // A re-run of one platform's build after the other's digest artifact expired would publish the image without that
    // platform. The platforms are the build job's matrix.
    const platforms = [];
    for (const index of indexes) {
        platforms.push(...(await platformImages(exec, index)).map((image) => image.platform.architecture));
    }

    if (platforms.sort().join(' ') !== 'amd64 arm64') {
        throw new Error(`the digests are for '${platforms.join(' ')}', not amd64 and arm64 once each`);
    }

    const tags = TAGS.split(' ');
    await exec.exec('docker', [
        'buildx',
        'imagetools',
        'create',
        // GHCR reads a multi-platform image's description from its index's annotations only.
        '--annotation',
        `index:org.opencontainers.image.description=${DESCRIPTION}`,
        '--annotation',
        `index:org.opencontainers.image.licenses=${LICENSES}`,
        ...tags.flatMap((tag) => ['--tag', `docker.io/${repository}:${tag}`, '--tag', `ghcr.io/${repository}:${tag}`]),
        ...indexes,
    ]);

    core.setOutput('digest', (await inspect(exec, `ghcr.io/${repository}:${tags[0]}`, 'Manifest')).digest);
};
