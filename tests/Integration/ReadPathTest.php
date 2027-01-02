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

final class ReadPathTest extends TestCase
{
    private PDO $pdo;

    protected function setUp(): void
    {
        if (DB_NAME !== 'izartu_test') {
            self::fail('Refusing to run against "' . DB_NAME . '"; expected izartu_test.');
        }

        $this->pdo = new PDO(
            'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASS,
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
        );

        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach (['bookmark_tag', 'bookmark', 'tag', 'user'] as $table) {
            $this->pdo->exec('TRUNCATE `' . $table . '`');
        }
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 1');

        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `user`
                (`id`, `username`, `email`, `hash`, `role`)
            VALUES
                (1, 'owner', 'owner@izartu.test', 'x', 'user')
            SQL,
        );
    }

    public function testOrderByDateReturnsBookmarksNewestFirst(): void
    {
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`title`, `hlink`, `text`, `user`, `created`, `modified`)
            VALUES
                ('Older', 'https://a.test', 'a', 1, '2026-01-01 10:00:00', '2026-01-01 10:00:00'),
                ('Newer', 'https://b.test', 'b', 1, '2026-01-02 10:00:00', '2026-01-02 10:00:00')
            SQL,
        );

        $page = $this->probe()->order(1);

        $this->assertSame(['Newer', 'Older'], array_column($page['bookmarks'], 'title'));
        $this->assertSame(1, $page['pages']);
    }

    public function testTagCloudCountsBookmarksPerTag(): void
    {
        $this->seedBookmarkWithTags();

        $cloud = $this->probe()->cloud();
        $counts = array_column($cloud, 'value', 'name');

        $this->assertSame(1, (int) $counts['php']);
        $this->assertSame(1, (int) $counts['sql']);
    }

    public function testViewersSeePublicBookmarksPlusTheirOwn(): void
    {
        $this->seedPublicAndPrivate();

        $anonymous = $this->probe()->order();
        $this->assertSame(['Public'], array_column($anonymous['bookmarks'], 'title'));

        $owner = $this->probe()->order(1);
        $this->assertSame(['Public', 'Secret'], array_column($owner['bookmarks'], 'title'));

        $otherUser = $this->probe()->order(2);
        $this->assertSame(['Public'], array_column($otherUser['bookmarks'], 'title'));
    }

    public function testCloudCountsOnlyBookmarksVisibleToTheViewer(): void
    {
        $this->seedPublicAndPrivate();

        $anonymous = array_column($this->probe()->cloud(), 'value', 'name');
        $this->assertSame(1, (int) $anonymous['php']);
        $this->assertArrayNotHasKey('secret', $anonymous);

        $owner = array_column($this->probe()->cloud(1), 'value', 'name');
        $this->assertSame(2, (int) $owner['php']);
        $this->assertSame(1, (int) $owner['secret']);

        $otherUser = array_column($this->probe()->cloud(2), 'value', 'name');
        $this->assertSame(1, (int) $otherUser['php']);
        $this->assertArrayNotHasKey('secret', $otherUser);
    }

    public function testRowsCarryTheOwnersUsername(): void
    {
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        $this->pdo->exec('TRUNCATE `user`');
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `user`
                (`id`, `username`, `email`, `hash`, `role`)
            VALUES
                (1, 'javi', 'javi@izartu.test', 'x', 'user')
            SQL,
        );
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`title`, `hlink`, `text`, `user`, `created`, `modified`)
            VALUES
                ('Mine', 'https://m.test', 'm', 1, '2026-01-01 10:00:00', '2026-01-01 10:00:00')
            SQL,
        );

        $page = $this->probe()->order(1);

        $this->assertSame('javi', $page['bookmarks'][0]->username);
    }

    public function testListFiltersByTag(): void
    {
        $this->seedPublicAndPrivate();

        $anonymous = $this->probe()->order(null, 1, ['php']);
        $this->assertSame(['Public'], array_column($anonymous['bookmarks'], 'title'));

        $owner = $this->probe()->order(1, 1, ['php']);
        $this->assertSame(['Public', 'Secret'], array_column($owner['bookmarks'], 'title'));

        $secret = $this->probe()->order(1, 1, ['secret']);
        $this->assertSame(['Secret'], array_column($secret['bookmarks'], 'title'));

        $unknown = $this->probe()->order(1, 1, ['nope']);
        $this->assertSame([], $unknown['bookmarks']);
        $this->assertSame(1, $unknown['pages']);
    }

    public function testATagFilterTellsAccentsApart(): void
    {
        $this->seedPublicAndPrivate();
        $this->pdo->exec("INSERT INTO `tag` (`id`, `name`) VALUES (3, 'avô')");
        $this->pdo->exec('INSERT INTO `bookmark_tag` (`bookmark`, `tag`) VALUES (1, 3)');

        $this->assertSame([], $this->probe()->order(null, 1, ['avó'])['bookmarks']);
        $this->assertSame(['Public'], array_column($this->probe()->order(null, 1, ['avô'])['bookmarks'], 'title'));
    }

    public function testListFiltersByUsername(): void
    {
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        $this->pdo->exec('TRUNCATE `user`');
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `user`
                (`id`, `username`, `email`, `hash`, `role`)
            VALUES
                (1, 'javi', 'javi@izartu.test', 'x', 'user'),
                (2, 'bob', 'bob@izartu.test', 'x', 'user')
            SQL,
        );
        $this->seedPublicAndPrivate();
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`id`, `title`, `hlink`, `text`, `user`, `visibility`, `created`, `modified`)
            VALUES
                (3, 'BobPublic', 'https://bp.test', 'b', 2, 'public', '2026-01-03 10:00:00', '2026-01-03 10:00:00')
            SQL,
        );

        $anonymous = $this->probe()->order(null, 1, [], 'javi');
        $this->assertSame(['Public'], array_column($anonymous['bookmarks'], 'title'));

        $owner = $this->probe()->order(1, 1, [], 'javi');
        $this->assertSame(['Public', 'Secret'], array_column($owner['bookmarks'], 'title'));

        $bob = $this->probe()->order(null, 1, [], 'bob');
        $this->assertSame(['BobPublic'], array_column($bob['bookmarks'], 'title'));

        $unknown = $this->probe()->order(null, 1, [], 'ghost');
        $this->assertSame([], $unknown['bookmarks']);
        $this->assertSame(1, $unknown['pages']);
    }

    public function testListIsPaginated(): void
    {
        $insert = $this->pdo->prepare(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`title`, `hlink`, `text`, `user`, `visibility`, `created`, `modified`)
            VALUES
                (:title, 'https://n.test', 'n', 1, 'public', :stamp, :stamp)
            SQL,
        );
        for ($i = 1; $i <= PAGE_SIZE + 2; $i++) {
            $insert->execute([':title' => 'B' . $i, ':stamp' => sprintf('2026-01-01 10:%02d:00', $i)]);
        }

        $first = $this->probe()->order();
        $this->assertCount(PAGE_SIZE, $first['bookmarks']);
        $this->assertSame(2, $first['pages']);
        $this->assertSame('B' . (PAGE_SIZE + 2), $first['bookmarks'][0]->title);

        $second = $this->probe()->order(null, 2);
        $this->assertSame(['B2', 'B1'], array_column($second['bookmarks'], 'title'));
        $this->assertSame(2, $second['pages']);
        $this->assertEquals($second, $this->probe()->order(null, PHP_INT_MAX), 'past the last page, the last one');
    }

    /**
     * Regression: with many bookmarks saved in one second, some were on two pages and others on none.
     */
    public function testBookmarksOfOneSecondAreEachOnOnePage(): void
    {
        $insert = $this->pdo->prepare(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`title`, `hlink`, `text`, `user`, `visibility`, `created`, `modified`)
            VALUES
                ('Tie', 'https://n.test', 'n', 1, 'public', '2026-01-01 10:00:00', '2026-01-01 10:00:00')
            SQL,
        );
        $total = PAGE_SIZE * 3 + 1;
        for ($i = 1; $i <= $total; $i++) {
            $insert->execute();
        }

        $ids = [];
        foreach (range(1, 4) as $page) {
            $ids = [...$ids, ...array_column($this->probe()->order(null, $page)['bookmarks'], 'id')];
        }

        $this->assertSame(range($total, 1), $ids);
    }

    public function testFilteringBySeveralTagsIntersects(): void
    {
        $this->seedMultiTag();

        $both = $this->probe()->order(null, 1, ['php', 'docs']);
        $this->assertSame(['Manual'], array_column($both['bookmarks'], 'title'));

        $one = $this->probe()->order(null, 1, ['php']);
        $this->assertCount(2, $one['bookmarks']);
    }

    public function testTheCloudFollowsTheTagFilter(): void
    {
        $this->seedMultiTag();

        $cloud = array_column($this->probe()->cloud(null, ['php']), 'value', 'name');

        $this->assertArrayNotHasKey('php', $cloud, 'the active filter is left out');
        $this->assertArrayNotHasKey('cocina', $cloud, 'tags outside the list are left out');
        $this->assertSame(1, (int) $cloud['docs']);
        $this->assertSame(1, (int) $cloud['testing']);
    }

    public function testCloudLinksDrillDownWithCanonicallySortedUrls(): void
    {
        $this->seedMultiTag();

        $urls = array_column((new ShowTag())->tagCloud(null, ['php']), 'url');

        $this->assertContains('tag/docs,php', $urls);
        $this->assertContains('tag/php,testing', $urls);
    }

    public function testTheCloudFollowsTheUserFilter(): void
    {
        $this->seedMultiTag();

        $cloud = array_column($this->probe()->cloud(null, [], 'javi'), 'value', 'name');

        $this->assertArrayNotHasKey('cocina', $cloud, "another user's tag");
        $this->assertSame(2, (int) $cloud['php']);
        $this->assertSame(1, (int) $cloud['docs']);
    }

    private function seedMultiTag(): void
    {
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        $this->pdo->exec('TRUNCATE `user`');
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `user`
                (`id`, `username`, `email`, `hash`, `role`)
            VALUES
                (1, 'javi', 'javi@izartu.test', 'x', 'user'),
                (2, 'bob', 'bob@izartu.test', 'x', 'user')
            SQL,
        );
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`id`, `title`, `hlink`, `text`, `user`, `visibility`, `created`, `modified`)
            VALUES
                (1, 'Manual', 'https://m.test', '', 1, 'public', '2026-01-01 10:00:00', '2026-01-01 10:00:00'),
                (2, 'PHPUnit', 'https://u.test', '', 1, 'public', '2026-01-02 10:00:00', '2026-01-02 10:00:00'),
                (3, 'Receta', 'https://r.test', '', 2, 'public', '2026-01-03 10:00:00', '2026-01-03 10:00:00')
            SQL,
        );
        $this->pdo->exec(
            "INSERT INTO `tag` (`id`, `name`) VALUES (1, 'php'), (2, 'docs'), (3, 'testing'), (4, 'cocina')",
        );
        $this->pdo->exec(
            'INSERT INTO `bookmark_tag` (`bookmark`, `tag`) VALUES (1, 1), (1, 2), (2, 1), (2, 3), (3, 4)',
        );
    }

    private function seedPublicAndPrivate(): void
    {
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`id`, `title`, `hlink`, `text`, `user`, `visibility`, `created`, `modified`)
            VALUES
                (1, 'Public', 'https://p.test', 'p', 1, 'public', '2026-01-02 10:00:00', '2026-01-02 10:00:00'),
                (2, 'Secret', 'https://s.test', 's', 1, 'private', '2026-01-01 10:00:00', '2026-01-01 10:00:00')
            SQL,
        );
        $this->pdo->exec("INSERT INTO `tag` (`id`, `name`) VALUES (1, 'php'), (2, 'secret')");
        $this->pdo->exec("INSERT INTO `bookmark_tag` (`bookmark`, `tag`) VALUES (1, 1), (2, 1), (2, 2)");
    }

    private function seedBookmarkWithTags(): void
    {
        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark`
                (`id`, `title`, `hlink`, `text`, `user`, `visibility`, `created`, `modified`)
            VALUES
                (1, 'B', 'https://b.test', 't', 1, 'public', '2026-01-01 10:00:00', '2026-01-01 10:00:00')
            SQL,
        );

        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `tag`
                (`id`, `name`)
            VALUES
                (1, 'php'),
                (2, 'sql')
            SQL,
        );

        $this->pdo->exec(
            <<<'SQL'
            INSERT INTO `bookmark_tag`
                (`bookmark`, `tag`)
            VALUES
                (1, 1),
                (1, 2)
            SQL,
        );
    }

    private function probe(): Bookmark
    {
        return new class extends Bookmark {
            use Tag;

            public function order(
                ?int $viewer = null,
                int $page = 1,
                array $tags = [],
                ?string $username = null,
            ): array {
                return $this->orderByDate($viewer, $page, $tags, $username);
            }

            public function cloud(?int $viewer = null, array $tags = [], ?string $username = null): array
            {
                return $this->getCloud($viewer, $tags, $username);
            }
        };
    }
}
