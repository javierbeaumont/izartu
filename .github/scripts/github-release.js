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

// The GitHub Release of TAG, with its files staged in DIST.
const { createHash } = require('node:crypto');
const { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { capture } = require('./commands.js');

// Whether TAG's release is published, after deleting the draft a run that did not finish left. Only `create` makes
// drafts, and the workflow runs one at a time.
async function published({ github, context, core }) {
    const { TAG: tag } = process.env;

    const releases = await github.paginate(github.rest.repos.listReleases, { ...context.repo, per_page: 100 });
    const release = releases.find((candidate) => candidate.tag_name === tag);

    if (release?.draft) {
        core.warning(`${tag}'s release is a draft a run did not finish: deleted, to be created again`);
        await github.rest.repos.deleteRelease({ ...context.repo, release_id: release.id });

        return false;
    }

    return release !== undefined;
}

// Stages in DIST the release's files: the source archive of the checkout in RELEASE, its Compose file, and their
// SHA-256 checksums in `sha256sum`'s format.
async function stage({ exec }) {
    const { DIST: dist, RELEASE: checkout, VERSION: version } = process.env;
    const prefix = `izartu-${version}`;

    mkdirSync(dist);
    await exec.exec('git', [
        '-C',
        checkout,
        'archive',
        '--format=tar.gz',
        `--prefix=${prefix}/`,
        `--output=${dist}/${prefix}.tar.gz`,
        'HEAD',
    ]);
    copyFileSync(`${checkout}/docker/compose.yaml`, `${dist}/compose.yaml`);

    const checksums = readdirSync(dist)
        .sort()
        .map((name) => `${createHash('sha256').update(readFileSync(`${dist}/${name}`)).digest('hex')}  ${name}\n`);
    writeFileSync(`${dist}/checksums.txt`, checksums.join(''));
}

// Creates TAG's release as a draft, uploads the files, then publishes it. Its title is the tag's subject, and its notes
// the rest of the tag's message, without the signature, both read from the tag's checkout in RELEASE.
async function create({ github, context, exec }) {
    const { DIST: dist, RELEASE: checkout, TAG: tag } = process.env;
    const message = async (part) =>
        (await capture(exec, 'git', ['-C', checkout, 'tag', '--list', `--format=%(contents:${part})`, tag])).trimEnd();

    // Without the tag, GitHub would create it on the default branch.
    await github.rest.git.getRef({ ...context.repo, ref: `tags/${tag}` });

    const { data: release } = await github.rest.repos.createRelease({
        ...context.repo,
        tag_name: tag,
        name: await message('subject'),
        body: await message('body'),
        draft: true,
    });

    for (const name of readdirSync(dist)) {
        const data = readFileSync(`${dist}/${name}`);

        await github.rest.repos.uploadReleaseAsset({
            ...context.repo,
            release_id: release.id,
            name,
            data,
            headers: { 'content-type': 'application/octet-stream', 'content-length': data.length },
        });
    }

    await github.rest.repos.updateRelease({ ...context.repo, release_id: release.id, draft: false });
}

module.exports = { create, published, stage };
