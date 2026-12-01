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

// Tags on Docker Hub and GHCR, as each of TAGS, the image made of the per-platform indexes whose digests name the files
// in DIGESTS, with the index annotated with the image's description and licenses. Docker Hub gets a copy of GHCR's.
const { readdirSync } = require('node:fs');
const { checkPlatformImages, inspect } = require('./commands.js');

module.exports = async ({ context, core, exec }) => {
    const { DIGESTS, TAGS } = process.env;
    const repository = `${context.repo.owner}/${context.repo.repo}`;
    const indexes = readdirSync(DIGESTS).sort().map((digest) => `ghcr.io/${repository}@sha256:${digest}`);

    await checkPlatformImages(exec, indexes);

    // GHCR reads a multi-platform image's description from its index's annotations only. The labels are the same on
    // every platform.
    const labels = (await inspect(exec, indexes[0], 'Image'))?.config?.Labels ?? {};
    const annotations = [];

    for (const name of ['description', 'licenses']) {
        const label = `org.opencontainers.image.${name}`;

        if (!labels[label]) {
            throw new Error(`${indexes[0]} has no label ${label}`);
        }

        annotations.push('--annotation', `index:${label}=${labels[label]}`);
    }

    const tags = TAGS.split(' ');
    await exec.exec('docker', [
        'buildx',
        'imagetools',
        'create',
        ...annotations,
        ...tags.flatMap((tag) => ['--tag', `docker.io/${repository}:${tag}`, '--tag', `ghcr.io/${repository}:${tag}`]),
        ...indexes,
    ]);

    core.setOutput('digest', (await inspect(exec, `ghcr.io/${repository}:${tags[0]}`, 'Manifest')).digest);
};
