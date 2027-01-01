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

// Resolves the release a run of the container images workflow publishes: the tag vX.Y.Z pushed, or the newest on a
// scheduled run or one by hand on main, which publishes it if its tag's run did not and otherwise rebuilds it in place;
// any other ref is refused. It is published as X.Y.Z, X.Y and latest, and its docker/compose.yaml has to name X.Y. The
// packaging is one commit of main for the whole run, and PHP one version: the newest patch of the newest php-X.Y in the
// packaging's docker/dev/.
const { capture, checkTag, newestPhp, phpSeries } = require('./commands.js');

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

    if (context.eventName !== 'push') {
        if (context.ref !== 'refs/heads/main') {
            throw new Error(`refusing to run on ${context.ref}: run it on main, whose packaging it takes`);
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

    const ancestry = await exec.getExecOutput('git', ['merge-base', '--is-ancestor', `refs/tags/${tag}`, packaging], {
        ignoreReturnCode: true,
    });

    // 1 is "not an ancestor"; any other failure is git's own error.
    if (ancestry.exitCode === 1) {
        throw new Error(`refusing to publish tag ${tag}: main does not have its commit; push main, then run by hand`);
    }

    if (ancestry.exitCode !== 0) {
        throw new Error(`${tag}'s commit: git merge-base failed with ${ancestry.exitCode}: ${ancestry.stderr.trim()}`);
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

    const series = await phpSeries(exec, packaging);
    const php = await newestPhp(exec, series);
    const moved = [version, minor, 'latest'];
    const published = {};

    for (const name of moved) {
        const ref = `ghcr.io/${context.repo.owner}/${context.repo.repo}:${name}`;
        published[name] = await checkTag(exec, ref, version, packaging, php);
        core.info(`${ref}: ${published[name] ? 'OK' : 'not published'}`);
    }

    core.setOutput('commit', commit);
    core.setOutput('packaging', packaging);
    core.setOutput('php-sha256', php.sha256);
    core.setOutput('php-version', php.version);
    core.setOutput('published', published[version]);
    core.setOutput('tag', tag);
    core.setOutput('tags', moved.join(' '));
    core.setOutput('version', version);

    await core.summary
        .addRaw(`${tag}'s code with the packaging of main at ${packaging}`, true)
        .addRaw(`PHP ${php.version}, the newest patch of ${series}`, true)
        .write();
};
