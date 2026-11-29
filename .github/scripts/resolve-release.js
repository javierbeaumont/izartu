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

// Resolves the release a run of the container images workflow publishes: the tag vX.Y.Z pushed, or the newest on a run
// by hand on main, which publishes it if its tag's run did not and otherwise rebuilds it in place; any other ref is
// refused. It is published as X.Y.Z, X.Y and latest, and its docker/compose.yaml has to name X.Y. The packaging is one
// commit of main for the whole run.
const { capture } = require('./commands.js');

const RELEASE = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

module.exports = async ({ context, core, exec }) => {
    const git = async (...args) => (await capture(exec, 'git', args)).trim();

    const tags = await git('tag', '--list', 'v*', '--sort=-version:refname');
    const newest = tags.split('\n').find((candidate) => RELEASE.test(candidate));

    if (!newest) {
        throw new Error('refusing to publish: no release tag vMAJOR.MINOR.PATCH');
    }

    let tag;
    let packaging;

    if (context.eventName === 'workflow_dispatch') {
        if (context.ref !== 'refs/heads/main') {
            throw new Error(`refusing to run on ${context.ref}: a run by hand is on main, whose packaging it takes`);
        }

        tag = newest;
        packaging = context.sha;
    } else {
        tag = context.ref.replace(/^refs\/tags\//, '');

        if (!RELEASE.test(tag)) {
            throw new Error(`refusing to publish tag '${tag}': not vMAJOR.MINOR.PATCH`);
        }

        if (tag !== newest) {
            throw new Error(`refusing to publish tag ${tag}: only the latest release, ${newest}, is maintained`);
        }

        packaging = await git('rev-parse', 'origin/main');
    }

    const status = await exec.exec('git', ['merge-base', '--is-ancestor', `refs/tags/${tag}`, packaging], {
        ignoreReturnCode: true,
    });

    if (status !== 0) {
        throw new Error(`refusing to publish tag ${tag}: main does not have its commit; push main, then run by hand`);
    }

    const commit = await git('rev-parse', `refs/tags/${tag}^{commit}`);

    // The provenance names the run's commit: on a push, the tag's, which has to be the packaging's.
    if (context.eventName === 'push' && commit !== packaging) {
        throw new Error(`refusing to publish tag ${tag}: main has moved past its commit; run by hand on main`);
    }

    if ((await git('cat-file', '-t', `refs/tags/${tag}`)) !== 'tag') {
        throw new Error(`refusing to publish tag ${tag}: not annotated; its message is the release's title and notes`);
    }

    const version = tag.slice(1);
    const minor = version.replace(/\.[^.]*$/, '');
    const compose = await git('show', `refs/tags/${tag}:docker/compose.yaml`);
    const named = [...compose.matchAll(/^ *image: javierbeaumont\/izartu:(.*)$/gm)].map((match) => match[1]).join('\n');

    if (named !== minor) {
        throw new Error(`${tag}'s docker/compose.yaml names the image ${named}, not ${minor}`);
    }

    const image = `ghcr.io/${context.repo.owner}/${context.repo.repo}:${version}`;
    const inspection = await exec.getExecOutput('docker', ['buildx', 'imagetools', 'inspect', image], {
        ignoreReturnCode: true,
    });

    if (inspection.exitCode !== 0 && !inspection.stderr.includes(`${image}: not found`)) {
        throw new Error(inspection.stderr.trim());
    }

    core.setOutput('commit', commit);
    core.setOutput('packaging', packaging);
    core.setOutput('published', inspection.exitCode === 0);
    core.setOutput('tag', tag);
    core.setOutput('tags', `${version} ${minor} latest`);
    core.setOutput('version', version);

    await core.summary.addRaw(`${tag}'s code with the packaging of main at ${packaging}`, true).write();
};
