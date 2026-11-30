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

// Extracts TAG's archive to RUNNER_TEMP/source, and exports its commit's time as SOURCE_DATE_EPOCH.
const { mkdirSync } = require('node:fs');
const { capture } = require('./commands.js');

module.exports = async ({ core, exec }) => {
    const { RUNNER_TEMP: temp, TAG: tag } = process.env;
    const ref = `refs/tags/${tag}`;

    mkdirSync(`${temp}/source`);
    await exec.exec('git', ['archive', `--output=${temp}/source.tar`, ref]);
    await exec.exec('tar', ['-x', '-f', `${temp}/source.tar`, '-C', `${temp}/source`]);

    core.exportVariable('SOURCE_DATE_EPOCH', (await capture(exec, 'git', ['log', '-1', '--format=%ct', ref])).trim());
};
