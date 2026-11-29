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

// Deletes from GHCR the per-platform indexes whose digests name the files in DIGESTS, unreferenced once the tagged
// index lists their images. By digest: those images are untagged versions too.
const { readdirSync } = require('node:fs');

module.exports = async ({ github, context, core }) => {
    const { owner: username, repo: package_name } = context.repo;
    const containerPackage = { package_type: 'container', package_name, username };

    const versions = await github.paginate(github.rest.packages.getAllPackageVersionsForPackageOwnedByUser, {
        ...containerPackage,
        per_page: 100,
    });

    for (const name of readdirSync(process.env.DIGESTS).map((digest) => `sha256:${digest}`)) {
        const version = versions.find((candidate) => candidate.name === name);

        if (!version && process.env.GITHUB_RUN_ATTEMPT > 1) {
            core.warning(`GHCR has no version ${name}: already deleted`);
            continue;
        }

        if (!version) {
            throw new Error(`GHCR has no version ${name}`);
        }

        await github.rest.packages.deletePackageVersionForUser({ ...containerPackage, package_version_id: version.id });
    }
};
