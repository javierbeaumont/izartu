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

final class PasswordParameterTest extends TestCase
{
    /**
     * Regression: a login that failed on a database error logged the first 15 characters of the password.
     */
    public function testEveryPasswordParameterIsMarkedSensitive(): void
    {
        $unmarked = [];
        foreach (glob(PRIVATE_DIR . 'class/*.php') as $file) {
            $class = new ReflectionClass(basename($file, '.php'));
            foreach ($class->getMethods() as $method) {
                foreach ($method->getParameters() as $parameter) {
                    if ($parameter->getName() === 'password' && !$parameter->getAttributes(SensitiveParameter::class)) {
                        $unmarked[] = $class->getName() . '::' . $method->getName() . '()';
                    }
                }
            }
        }

        $this->assertSame([], $unmarked);
    }
}
