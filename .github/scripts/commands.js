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

// Fails if publishing VERSION, with the packaging at commit PACKAGING, as REF would move it back: VERSION older than
// REF's version label, or REF's packaging label outside PACKAGING's history. Whether REF is published.
async function checkTag(exec, ref, version, packaging) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
        throw new Error(`not a version of izartu: '${version}'`);
    }

    const resolution = await exec.getExecOutput('git', ['rev-parse', '--verify', `${packaging}^{commit}`], {
        ignoreReturnCode: true,
    });

    if (resolution.exitCode !== 0) {
        throw new Error(`not a commit: '${packaging}'`);
    }

    const commit = resolution.stdout.trim();

    const args = ['buildx', 'imagetools', 'inspect', ref, '--format', '{{json .Image}}'];
    const inspection = await exec.getExecOutput('docker', args, { silent: true, ignoreReturnCode: true });

    if (inspection.exitCode !== 0) {
        if (inspection.stderr.includes(`${ref}: not found`)) {
            return false;
        }

        throw new Error(`${ref}: ${inspection.stderr.trim()}`);
    }

    process.stderr.write(inspection.stderr);

    // One image, or one per platform; null for what is no image.
    const inspected = JSON.parse(inspection.stdout);
    const images = inspected?.config ? [inspected] : Object.values(inspected ?? {});

    if (images.length === 0) {
        throw new Error(`${ref} is not an image`);
    }

    const label = (name) => [...new Set(images.map((platform) => platform.config?.Labels?.[name] ?? null))];
    const shown = (values) => values.map((value) => value ?? 'none').join(' ');

    const published = label('org.opencontainers.image.version');
    const parts = (text) => text.split('.').map(Number);

    if (published.length === 1 && published[0] === null) {
        throw new Error(`${ref} has no label org.opencontainers.image.version`);
    }

    if (published.length !== 1 || !/^\d+\.\d+\.\d+$/.test(published[0])) {
        throw new Error(`${ref} has no single version of izartu: '${shown(published)}'`);
    }

    const [ours, theirs] = [parts(version), parts(published[0])];
    const difference = ours.map((part, i) => part - theirs[i]).find(Boolean);

    if (difference < 0) {
        throw new Error(`izartu ${version} is older than ${ref}'s ${published[0]}`);
    }

    // Images published before the label have none.
    const packagings = label('org.izartu.packaging');

    if (packagings.length !== 1 || (packagings[0] !== null && !/^[0-9a-f]{40}$/.test(packagings[0]))) {
        throw new Error(`${ref} has no single packaging commit: '${shown(packagings)}'`);
    }

    if (packagings[0] === null) {
        return true;
    }

    const ancestry = await exec.getExecOutput('git', ['merge-base', '--is-ancestor', packagings[0], commit], {
        ignoreReturnCode: true,
    });

    // 1 is "not an ancestor"; 128, as for a commit the clone lacks, is git's own error.
    if (ancestry.exitCode === 1) {
        throw new Error(`${ref}'s packaging, ${packagings[0]}, is not in ${packaging}'s history`);
    }

    if (ancestry.exitCode !== 0) {
        const failure = `git merge-base failed with ${ancestry.exitCode}: ${ancestry.stderr.trim()}`;
        throw new Error(`${ref}'s packaging, ${packagings[0]}: ${failure}`);
    }

    return true;
}

module.exports = { capture, checkPlatformImages, checkTag, inspect };
