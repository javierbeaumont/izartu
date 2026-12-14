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

const { randomBytes } = require('node:crypto');

const SHA256 = /^[0-9a-f]{64}$/;
const VERSION = /^\d+\.\d+\.\d+$/;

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

// The images in INSPECTED, REF's field Image: one, or one per platform; it fails if there are none, as on null.
function platformConfigs(ref, inspected) {
    const images = inspected?.config ? [inspected] : Object.values(inspected ?? {});

    if (images.length === 0) {
        throw new Error(`${ref} is not an image`);
    }

    return images;
}

// The values of the label NAME on IMAGES, each once, null for an image without it.
function labelValues(images, name) {
    return [...new Set(images.map((image) => image.config?.Labels?.[name] ?? null))];
}

// The PHP version that every image of REF names in its label org.izartu.php.version.
function imagePhp(ref, images) {
    const values = labelValues(images, 'org.izartu.php.version');

    if (values.length !== 1 || !VERSION.test(values[0] ?? '')) {
        throw new Error(`${ref} has no single PHP version: '${values.map((value) => value ?? 'none').join(' ')}'`);
    }

    return values[0];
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

// Below zero when VERSION is older than OTHER, zero when the same; both with the same number of parts.
function compareVersions(version, other) {
    const [parts, otherParts] = [version, other].map((text) => text.split('.').map(Number));

    return parts.map((part, i) => part - otherParts[i]).find(Boolean) ?? 0;
}

// The image's PHP series, X.Y: the newest php-X.Y in docker/dev/ at COMMIT.
async function phpSeries(exec, commit) {
    const series = (await capture(exec, 'git', ['ls-tree', '--name-only', `${commit}:docker/dev/`]))
        .split('\n')
        .map((name) => name.match(/^php-(\d+\.\d+)$/)?.[1])
        .filter(Boolean)
        .sort(compareVersions)
        .at(-1);

    if (!series) {
        throw new Error(`no php-X.Y in docker/dev/ at ${commit}`);
    }

    return series;
}

// The newest patch of PHP SERIES and its tar.xz's sha256 on php.net, as { version, sha256 }; a unique query bypasses
// php.net's CDN cache.
async function newestPhp(exec, series) {
    const url = `https://www.php.net/releases/index.php?json&version=${series}&_=${randomBytes(8).toString('hex')}`;
    const args = ['-fsS', '--retry', '3', '--connect-timeout', '10', '--max-time', '30', url];
    let answer;

    try {
        answer = JSON.parse(await capture(exec, 'curl', args));
    } catch (error) {
        if (!(error instanceof SyntaxError)) {
            throw error;
        }
    }

    if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) {
        throw new Error('php.net answered no JSON object');
    }

    if ('error' in answer) {
        throw new Error(`php.net: ${JSON.stringify(answer.error)}`);
    }

    const { version } = answer;

    if (typeof version !== 'string' || !VERSION.test(version) || !version.startsWith(`${series}.`)) {
        throw new Error(`php.net answered no patch of ${series}: '${version ?? ''}'`);
    }

    const file = `php-${version}.tar.xz`;
    const sources = Array.isArray(answer.source) ? answer.source : [];
    const sha256 = sources.find((source) => source?.filename === file)?.sha256;

    if (typeof sha256 !== 'string' || !SHA256.test(sha256)) {
        throw new Error(`php.net answered no sha256 of ${file}: '${sha256 ?? ''}'`);
    }

    return { version, sha256 };
}

// Fails if publishing VERSION, with the packaging at commit PACKAGING and PHP { version, sha256 }, as REF would move it
// back: VERSION older than REF's version label, REF's packaging label outside PACKAGING's history, or PHP older than
// REF's; the same PHP with another sha256 fails too. Whether REF is published.
async function checkTag(exec, ref, version, packaging, php) {
    if (!VERSION.test(version)) {
        throw new Error(`not a version of izartu: '${version}'`);
    }

    if (!VERSION.test(php.version)) {
        throw new Error(`not a PHP version: '${php.version}'`);
    }

    if (!SHA256.test(php.sha256)) {
        throw new Error(`not a sha256 of PHP: '${php.sha256}'`);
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

    const images = platformConfigs(ref, JSON.parse(inspection.stdout));
    const label = (name) => labelValues(images, name);
    const shown = (values) => values.map((value) => value ?? 'none').join(' ');

    const published = label('org.opencontainers.image.version');

    if (published.length === 1 && published[0] === null) {
        throw new Error(`${ref} has no label org.opencontainers.image.version`);
    }

    if (published.length !== 1 || !VERSION.test(published[0])) {
        throw new Error(`${ref} has no single version of izartu: '${shown(published)}'`);
    }

    if (compareVersions(version, published[0]) < 0) {
        throw new Error(`izartu ${version} is older than ${ref}'s ${published[0]}`);
    }

    const publishedPhp = imagePhp(ref, images);
    const phpDifference = compareVersions(php.version, publishedPhp);

    if (phpDifference < 0) {
        throw new Error(`PHP ${php.version} is older than ${ref}'s ${publishedPhp}`);
    }

    // Images published before the label have none.
    const sha256s = label('org.izartu.php.sha256');

    if (sha256s.length !== 1) {
        throw new Error(`${ref} has no single sha256 of its PHP: '${shown(sha256s)}'`);
    }

    if (phpDifference === 0 && sha256s[0] !== null && sha256s[0] !== php.sha256) {
        throw new Error(`${ref}'s PHP ${publishedPhp} has the sha256 ${sha256s[0]}, not ${php.sha256}`);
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

module.exports = {
    VERSION,
    capture,
    checkPlatformImages,
    checkTag,
    compareVersions,
    imagePhp,
    inspect,
    newestPhp,
    phpSeries,
    platformConfigs,
};
