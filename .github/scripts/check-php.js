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

// Outputs `newer`: whether the newest patch of the newest php-X.Y in docker/dev/ is newer than IMAGE's PHP.
const commands = require('./commands.js');

module.exports = async ({ core, exec }) => {
    const { IMAGE } = process.env;
    const php = await commands.newestPhp(exec, await commands.phpSeries(exec, 'HEAD'));
    const images = commands.platformConfigs(IMAGE, await commands.inspect(exec, IMAGE, 'Image'));
    const published = commands.imagePhp(IMAGE, images);
    const newer = commands.compareVersions(php.version, published) > 0;

    core.setOutput('newer', newer);

    await core.summary.addRaw(`PHP ${php.version} on php.net, ${published} in ${IMAGE}`, true).write();
};
