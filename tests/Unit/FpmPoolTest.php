<?php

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

use PHPUnit\Framework\TestCase;

final class FpmPoolTest extends TestCase
{
    /**
     * Regression: in the image, until index.php ran, PHP showed its errors on the page and logged none.
     */
    public function testErrorsGoToTheLogAndNotToThePage(): void
    {
        $config = parse_ini_file(dirname(PRIVATE_DIR) . '/docker/rootfs/usr/local/etc/php-fpm.conf', true);

        $this->assertSame(['display_errors' => '', 'log_errors' => '1'], $config['www']['php_flag'] ?? []);
    }
}
