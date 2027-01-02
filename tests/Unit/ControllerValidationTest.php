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

final class ControllerValidationTest extends TestCase
{
    public function testValidBookmarkHasNoErrors(): void
    {
        $this->assertSame([], Controller::validate($this->bookmark()));
    }

    public function testTitleIsRequired(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->title = '';

        $this->assertArrayHasKey('title', Controller::validate($bookmark));
    }

    /**
     * Regression: the bookmark was listed with nothing to read or click.
     */
    public function testATitleWithNothingVisibleIsRejected(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->title = "\u{a0}\u{200b}";

        $this->assertArrayHasKey('title', Controller::validate($bookmark));
    }

    public function testLinkMustBeAValidUrl(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->hlink = 'not a url';

        $this->assertArrayHasKey('link', Controller::validate($bookmark));
    }

    public function testLinkIsRequired(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->hlink = '';

        $this->assertArrayHasKey('link', Controller::validate($bookmark));
    }

    public function testDescriptionIsOptional(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->text = '';

        $this->assertSame([], Controller::validate($bookmark));
    }

    /**
     * @return list<string>
     */
    public static function dangerousUrls(): array
    {
        return [
            ['javascript:alert(1)'],
            ['javascript://comment%0aalert(1)'],
            ['javascript:alert(1)//http://host.test/'],
            ['data:text/html,<script>alert(1)</script>'],
            ['file:///etc/passwd'],
            ['ftp://host/file'],
            ['http://user:pass@host.test/'],
            ['http://bob@host.test/'],
            ["http://host.test/\npath"],
            ['//host.test/no-scheme'],
            ['http://'],
            ["https://host.test/a\u{a0}b"],
            ["https://host.test/\xff"],
            ['https://<b>/'],
            ['https://host.test%00/'],
            ['https://host\\.test/'],
            ['https://host^.test/'],
            ['https://host|.test/'],
            ['http://[::1'],
            ['http://[zz]/'],
            ['https://a[b.test/'],
            ['https://a]b.test/'],
            ["https://host.test/a\u{200b}"],
            ["https://host.test/\u{202e}a"],
            ['https://host.test:80abc/'],
            ['https://host.test:65536/'],
            ['https://host.test:80@evil.test/'],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('dangerousUrls')]
    public function testRejectsUnsafeOrMalformedUrls(string $url): void
    {
        $bookmark = $this->bookmark();
        $bookmark->hlink = $url;

        $this->assertArrayHasKey('link', Controller::validate($bookmark));
    }

    /**
     * @return list<string>
     */
    public static function validUrls(): array
    {
        return [
            ['https://example.org'],
            ['http://example.org/path?q=1#frag'],
            ['https://sub.example.org:8443/a/b'],
            ['http://localhost/dev'],
            ['http://192.168.1.10/router'],
            ['http://[::1]:8080/'],
            ['http://[::ffff:192.0.2.1]/'],
            ['https://example.org#frag'],
            ['HTTPS://host.test:?q=user@host.test'],
            ["https://fa.wikipedia.org/wiki/\u{645}\u{6cc}\u{200c}\u{62e}"],
            ["https://emojipedia.org/\u{1f468}\u{200d}\u{1f4bb}"],
            ["https://es.wikipedia.org/wiki/Espa\u{f1}a?q=\u{f1}#\u{f1}"],
            ["https://m\u{fc}nchen.de/"],
            ['https://my_host.example.com/x'],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('validUrls')]
    public function testAcceptsHttpAndHttpsUrls(string $url): void
    {
        $bookmark = $this->bookmark();
        $bookmark->hlink = $url;

        $this->assertArrayNotHasKey('link', Controller::validate($bookmark));
    }

    public function testTitleLengthIsCapped(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->title = str_repeat("\u{f1}", 256);

        $this->assertSame(
            'The title is too long by 1 (max 255 characters).',
            Controller::validate($bookmark)['title'] ?? null,
        );
    }

    public function testDescriptionLengthIsCapped(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->text = str_repeat('a', 1025);

        $this->assertSame(
            'The description is too long by 1 (max 1024 characters).',
            Controller::validate($bookmark)['description'] ?? null,
        );
    }

    public function testUrlLengthIsCapped(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->hlink = 'https://e.test/' . str_repeat('a', 2048);

        $this->assertSame(
            'The URL is too long by 15 (max 2048 characters).',
            Controller::validate($bookmark)['link'] ?? null,
        );
    }

    /**
     * Regression: invalid bytes in the title or description gave a 500, and in a tag were saved as `?`.
     */
    public function testInvalidUtf8IsRejected(): void
    {
        $bookmark = $this->bookmark();
        $bookmark->title = "bad\xfftitle";
        $bookmark->text = "bad\xfftext";

        $this->assertSame(['title', 'description'], array_keys(Controller::validate($bookmark)));
        $this->assertNotNull(Controller::tagError("ok,bad\xfftag"));
    }

    public function testTagsAreFineWithinLimits(): void
    {
        $this->assertNull(Controller::tagError(implode(',', range(1, 25))));
        $this->assertNull(Controller::tagError(''));
    }

    public function testTooManyTagsIsRejected(): void
    {
        $this->assertNotNull(Controller::tagError(implode(',', range(1, 26))));
    }

    public function testAnOverlongTagIsRejected(): void
    {
        $this->assertSame(
            'The tag "' . str_repeat("\u{f1}", 20) . '..." is too long by 1 (max 255 characters).',
            Controller::tagError('ok,' . str_repeat("\u{f1}", 256)),
        );
    }

    /**
     * Regression: the links of a tag such as `..` opened another page.
     */
    public function testATagNoLinkCanOpenIsRejected(): void
    {
        $this->assertSame('The tag "." is not allowed.', Controller::tagError('ok, .'));
        $this->assertSame('The tag ".." is not allowed.', Controller::tagError('..'));
        $this->assertSame('The tag "../.env" is not allowed.', Controller::tagError('../.env'));
        $this->assertNull(Controller::tagError('..., .net, a/.b'));
    }

    private function bookmark(): Bookmark
    {
        $bookmark = new Bookmark();
        $bookmark->title = 'Valid';
        $bookmark->hlink = 'https://valid.test/page';
        $bookmark->text = 'optional';

        return $bookmark;
    }
}
