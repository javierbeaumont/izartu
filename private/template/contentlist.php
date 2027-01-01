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
?>
<?php if ($editId === $bookmark->id && Auth::canManage($bookmark)): ?>
<?php
    $formAction = 'edit/' . $bookmark->id;
    if (!isset($formBookmark) || $formBookmark->id !== $bookmark->id) {
        $formBookmark = $bookmark;
        $formTags = implode(', ', $tagsByBookmark[$bookmark->id] ?? []);
        $formErrors = [];
    }
    include PRIVATE_DIR . 'template/bookmarkform.php';
    ?>
<?php else: ?>
<?php
        // The host only: a full URL can run to dozens of lines.
        $host = parse_url($bookmark->hlink, PHP_URL_HOST) ?: $bookmark->hlink;
        // The wording must match the moment it shows: an edited bookmark gains a clause for the modification.
        $edited = $bookmark->modified !== null && $bookmark->created !== null
            && $bookmark->modified !== $bookmark->created;
        $when = $bookmark->modified ?? $bookmark->created;
        $stamp = $bookmark->created === null ? '' : 'Added ' . Format::absolute($bookmark->created);
        // Seconds apart, the two moments render the same.
        if ($edited && Format::absolute($bookmark->modified) !== Format::absolute($bookmark->created)) {
            $stamp .= ', modified ' . Format::absolute($bookmark->modified);
        }
        ?>
          <article class="bookmark">
            <div class="bm-head">
              <a class="bm-title" href="<?php echo htmlspecialchars($bookmark->hlink); ?>"><?php
                  echo htmlspecialchars($bookmark->title); ?></a>
<?php if ($bookmark->visibility === Visibility::Private): ?>
              <span class="badge" title="Private: only you can see this"><span class="sr-only">Private</span></span>
<?php endif; ?>
            </div>
            <p class="bm-meta">By <a
                href="user/<?php echo htmlspecialchars(rawurlencode($bookmark->username)); ?>"><?php
                    echo htmlspecialchars($bookmark->username); ?></a> from <span
                class="host" title="<?php echo htmlspecialchars($bookmark->hlink); ?>"><?php
                    echo htmlspecialchars($host); ?></span><?php if ($when !== null): ?><?php
                        if ($edited): ?>, edited<?php endif; ?> <time
                datetime="<?php echo htmlspecialchars(Format::iso($when)); ?>"
                title="<?php echo htmlspecialchars($stamp); ?>"><?php
                        echo htmlspecialchars(Format::ago($when)); ?></time><?php endif; ?>.</p>
<?php if ($bookmark->text !== ''): ?>
            <p class="bm-desc"><?php echo htmlspecialchars($bookmark->text); ?></p>
<?php endif; ?>
            <div class="bm-foot">
<?php $names = $tagsByBookmark[$bookmark->id] ?? []; ?>
              <span class="bm-tags">
<?php foreach ($names as $name): ?>
                <a class="chip<?php if (in_array($name, $tagNames, true)): ?> active<?php endif; ?>"
                  href="tag/<?php echo htmlspecialchars(rawurlencode($name)); ?>"><?php
                    echo htmlspecialchars($name); ?></a>
<?php endforeach; ?>
              </span>
<?php if (Auth::canManage($bookmark)): ?>
<?php $editUrl = $route . '?' . ($page > 1 ? 'page=' . $page . '&' : '') . 'edit=' . $bookmark->id; ?>
              <a class="edit" href="<?php echo htmlspecialchars($editUrl); ?>">Edit</a>
<?php endif; ?>
            </div>
          </article>
<?php endif; ?>
