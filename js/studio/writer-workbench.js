/* EvilArchives Author Studio — Reusable Writer Workbench Helpers
   Access-list Patreon HTML+MD formatter (matching writer.html & tests/writer-access-list.test.js),
   Chapter Notes (scratchpads) helpers, Markdown/Plain cache (stripping images & .chapter-media-embed),
   OpenRouter 24h model catalog cache, and Test Account tier override modal. */
(function () {
  'use strict';

  var markdownCache = new Map();

  function rankOf(tier) {
    return Number((tier && (tier.tier_rank != null ? tier.tier_rank : tier.rank)) || 0);
  }

  function readerBaseUrl() {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG;
    if (cfg && cfg.publicBaseUrl) {
      try {
        var u = new URL('index.html', String(cfg.publicBaseUrl).replace(/\/?$/, '/'));
        return u.href;
      } catch (_) {}
    }
    try {
      return new URL('index.html', window.location.href).href;
    } catch (_) {
      return 'index.html';
    }
  }

  function buildReaderChapterUrl(chapterId) {
    var u = new URL(readerBaseUrl());
    u.hash = '/read/' + encodeURIComponent(chapterId);
    return u.href;
  }

  function positionOf(chapter) {
    if (!chapter) return 0;
    if (chapter.reading_position != null && Number.isFinite(Number(chapter.reading_position))) {
      return Number(chapter.reading_position);
    }
    return Number(chapter.chapter_order || 0);
  }

  function displayNumberOf(chapter) {
    if (!chapter) return '';
    if (chapter.display_number != null && String(chapter.display_number).trim() !== '') {
      return String(chapter.display_number).trim();
    }
    if (chapter.display_number === null) return '';
    if (chapter.chapter_order != null) return String(chapter.chapter_order);
    return '';
  }

  function formatChapterDisplayTitle(chapter) {
    var rawTitle = String((chapter && chapter.title) || '').replace(/\s+/g, ' ').trim();
    var disp = displayNumberOf(chapter);
    if (/^chapter\b/i.test(rawTitle)) return rawTitle;
    if (disp) return 'Chapter ' + disp + (rawTitle ? ': ' + rawTitle : '');
    return rawTitle || ('Chapter ' + (positionOf(chapter) || '?'));
  }

  function writerAudience(chapter, tiers) {
    if (!chapter) return { blocked: true, audience: 'Unavailable' };
    if (!chapter.is_nsfw && !chapter.required_tier_id) {
      return {
        audience: 'everyone',
        tierRank: -Infinity,
        effectiveRank: 0,
        groupKey: '__free__',
        slug: 'public',
        label: 'Public'
      };
    }
    var tier = (tiers || []).find(function (t) { return t && t.id === chapter.required_tier_id; });
    if (!tier || tier.is_active === false) {
      return { blocked: true, audience: 'Unavailable' };
    }
    var r = rankOf(tier);
    if (chapter.is_nsfw && r < 5) {
      return { blocked: true, audience: 'Unavailable' };
    }
    if (tier.slug === 'webnovel-pass' || r === 5) {
      return {
        audience: 'Mature Access Pass and paid tiers',
        tierRank: 5,
        effectiveRank: 5,
        groupKey: '__mature__',
        slug: 'webnovel-pass',
        label: 'Mature Access Pass (18+)'
      };
    }
    var higher = (tiers || []).some(function (other) {
      return other && other.is_active !== false && rankOf(other) > r;
    });
    return {
      audience: tier.name + (higher ? ' and higher tiers' : ''),
      tierRank: r,
      effectiveRank: r,
      groupKey: String(tier.id),
      slug: tier.slug || String(tier.id),
      label: tier.name
    };
  }

  function escapeMarkdownLinkTitle(value) {
    return String(value || '').replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
  }

  function escapeHtmlStr(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function chapterAccessListEntries(chapters, tiers, baseUrl) {
    var targetBase = baseUrl || readerBaseUrl();
    return (chapters || [])
      .slice()
      .sort(function (a, b) {
        var diff = positionOf(b) - positionOf(a);
        if (diff !== 0) return diff;
        return String(a.id || '').localeCompare(String(b.id || ''));
      })
      .map(function (chapter) {
        var access = writerAudience(chapter, tiers || []);
        if (access.blocked) {
          throw new Error('Access tier is missing or invalid for ' + (chapter.title || 'a chapter') + '. Assign an active tier before copying.');
        }
        var displayTitle = formatChapterDisplayTitle(chapter);
        var url = new URL(targetBase);
        url.hash = '/read/' + encodeURIComponent(chapter.id);
        return Object.assign({
          chapterId: chapter.id,
          readingPosition: positionOf(chapter),
          displayNumber: displayNumberOf(chapter),
          title: displayTitle,
          url: url.href,
          isNsfw: Boolean(chapter.is_nsfw)
        }, access);
      });
  }

  function chapterAccessListGroups(entries) {
    var groups = [];
    var byKey = new Map();
    (entries || []).forEach(function (entry) {
      var key = entry.groupKey || entry.audience;
      var group = byKey.get(key);
      if (!group) {
        group = { audience: entry.audience, tierRank: entry.tierRank != null ? entry.tierRank : -Infinity, entries: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      group.entries.push(entry);
    });
    return groups.sort(function (a, b) { return b.tierRank - a.tierRank; });
  }

  function chapterAccessListText(entries) {
    return chapterAccessListGroups(entries).map(function (group) {
      var lines = group.entries.map(function (e) {
        return '- [' + escapeMarkdownLinkTitle(e.title) + '](' + e.url + ')';
      });
      return 'Unlocked for ' + group.audience + ':\n' + lines.join('\n');
    }).join('\n\n');
  }

  function chapterAccessListHtml(entries) {
    return chapterAccessListGroups(entries).map(function (group) {
      var items = group.entries.map(function (e) {
        return '<li><a href="' + escapeHtmlStr(e.url) + '">' + escapeHtmlStr(e.title) + '</a></li>';
      }).join('');
      return '<p><strong>Unlocked for ' + escapeHtmlStr(group.audience) + ':</strong></p><ul>' + items + '</ul>';
    }).join('');
  }

  // Build ordered audience ladder A(c) for Format A (highest rank first)
  function buildAudienceLadder(tiers, isNsfw) {
    var paid = (tiers || [])
      .filter(function (t) { return t && t.is_active !== false && rankOf(t) >= 10; })
      .slice()
      .sort(function (a, b) { return rankOf(b) - rankOf(a); })
      .map(function (t) {
        return { slug: t.slug || String(t.id), name: t.name, rank: rankOf(t) };
      });
    var passTier = (tiers || []).find(function (t) { return t && t.slug === 'webnovel-pass' && t.is_active !== false; });
    if (isNsfw) {
      paid.push({
        slug: 'webnovel-pass',
        name: passTier ? (passTier.name + ' (18+)') : 'Mature Access Pass (18+)',
        rank: passTier ? rankOf(passTier) : 5
      });
    } else {
      paid.push({ slug: 'public', name: 'Public', rank: 0 });
    }
    return paid;
  }

  // Format A (default: New chapters by audience, exact per-item union clamped to live eligibility)
  // and Format B (Minimum access by chapter, live effective audience)
  function formatCombinedReleaseAccessList(batches, liveChapters, tiers, opts) {
    var options = opts || {};
    var format = String(options.format || 'A').toUpperCase() === 'B' ? 'B' : 'A';
    var targetBase = options.baseUrl || readerBaseUrl();

    var liveById = new Map();
    if (liveChapters instanceof Map) {
      liveChapters.forEach(function (v, k) { liveById.set(k, v); });
    } else {
      (liveChapters || []).forEach(function (ch) {
        if (ch && ch.id) liveById.set(ch.id, ch);
      });
    }

    var warnings = [];
    var excluded = {
      revertedBatches: 0,
      nonGainBatches: 0,
      unpublishedChapters: 0,
      deletedChapters: 0,
      correctedChapters: 0,
      blockedChapters: 0
    };

    var seenUnpublished = new Set();
    var seenDeleted = new Set();
    var seenBlocked = new Set();
    var selectedGainsByChapter = new Map(); // chapterId -> Map<slug, audienceObj>
    var survivingChapterIds = new Set();

    (batches || []).forEach(function (batch) {
      if (!batch) return;
      if (batch.reverted_at) {
        excluded.revertedBatches += 1;
        return;
      }
      if (batch.batch_type === 'undo' || batch.batch_type === 'unpublish') {
        excluded.nonGainBatches += 1;
        return;
      }
      var items = Array.isArray(batch.chapter_release_batch_items)
        ? batch.chapter_release_batch_items
        : (Array.isArray(batch.items) ? batch.items : []);

      items.forEach(function (item) {
        if (!item) return;
        if (!item.chapter_id) {
          excluded.deletedChapters += 1;
          return;
        }
        var liveCh = liveById.get(item.chapter_id);
        if (!liveCh) {
          if (!seenDeleted.has(item.chapter_id)) {
            seenDeleted.add(item.chapter_id);
            excluded.deletedChapters += 1;
          }
          return;
        }
        if (!liveCh.is_published) {
          if (!seenUnpublished.has(item.chapter_id)) {
            seenUnpublished.add(item.chapter_id);
            excluded.unpublishedChapters += 1;
          }
          return;
        }
        if (item.to_published !== true) return;

        var fromRank = item.from_published === false
          ? Infinity
          : Number(item.from_tier_rank != null ? item.from_tier_rank : 0);
        var toRank = Number(item.to_tier_rank != null ? item.to_tier_rank : 0);
        if (!(toRank < fromRank)) return;

        // Per-item exact gain set: A in A(c_live) where toRank <= rank(A) < fromRank
        var ladder = buildAudienceLadder(tiers, Boolean(liveCh.is_nsfw));
        var map = selectedGainsByChapter.get(liveCh.id);
        if (!map) {
          map = new Map();
          selectedGainsByChapter.set(liveCh.id, map);
        }
        ladder.forEach(function (aud) {
          if (toRank <= aud.rank && aud.rank < fromRank) {
            map.set(aud.slug, aud);
          }
        });
      });
    });

    if (excluded.revertedBatches > 0) {
      warnings.push(excluded.revertedBatches + ' undone/reverted batch' + (excluded.revertedBatches === 1 ? ' was' : 'es were') + ' excluded.');
    }
    if (excluded.nonGainBatches > 0) {
      warnings.push(excluded.nonGainBatches + ' undo/unpublish batch' + (excluded.nonGainBatches === 1 ? ' was' : 'es were') + ' excluded.');
    }
    if (excluded.unpublishedChapters > 0) {
      warnings.push(excluded.unpublishedChapters + ' currently unpublished chapter' + (excluded.unpublishedChapters === 1 ? ' was' : 's were') + ' excluded.');
    }
    if (excluded.deletedChapters > 0) {
      warnings.push(excluded.deletedChapters + ' deleted chapter' + (excluded.deletedChapters === 1 ? ' was' : 's were') + ' excluded.');
    }

    // Clamp per-chapter gains against live eligibility: rank(A) >= live_rank(c)
    var effectiveByAudience = new Map(); // slug -> { audienceSlug, audienceName, audienceRank, chapters: Map<chId, entry> }
    selectedGainsByChapter.forEach(function (gainMap, chId) {
      var liveCh = liveById.get(chId);
      if (!liveCh) return;
      var liveAccess = writerAudience(liveCh, tiers || []);
      if (liveAccess.blocked) {
        if (!seenBlocked.has(chId)) {
          seenBlocked.add(chId);
          excluded.blockedChapters += 1;
          warnings.push('"' + formatChapterDisplayTitle(liveCh) + '" has an invalid or inactive live tier and was excluded.');
        }
        return;
      }
      var liveRank = Number(liveAccess.effectiveRank || 0);
      var clampedOut = [];
      var keptCount = 0;

      gainMap.forEach(function (aud) {
        if (aud.rank >= liveRank) {
          keptCount += 1;
          var bucket = effectiveByAudience.get(aud.slug);
          if (!bucket) {
            bucket = {
              audienceSlug: aud.slug,
              audienceName: aud.name,
              audienceRank: aud.rank,
              chapters: new Map()
            };
            effectiveByAudience.set(aud.slug, bucket);
          }
          if (!bucket.chapters.has(chId)) {
            var u = new URL(targetBase);
            u.hash = '/read/' + encodeURIComponent(liveCh.id);
            bucket.chapters.set(chId, {
              chapterId: liveCh.id,
              readingPosition: positionOf(liveCh),
              displayNumber: displayNumberOf(liveCh),
              title: formatChapterDisplayTitle(liveCh),
              url: u.href,
              isNsfw: Boolean(liveCh.is_nsfw)
            });
          }
        } else {
          clampedOut.push(aud.name);
        }
      });

      if (clampedOut.length > 0) {
        excluded.correctedChapters += 1;
        warnings.push('"' + formatChapterDisplayTitle(liveCh) + '" was subsequently tightened/corrected (currently ' + (liveAccess.label || liveAccess.audience) + '); excluded from: ' + clampedOut.join(', ') + '.');
      }
      if (keptCount > 0) {
        survivingChapterIds.add(chId);
      }
    });

    if (format === 'B') {
      var survivingChapters = Array.from(survivingChapterIds)
        .map(function (id) { return liveById.get(id); })
        .filter(Boolean);
      if (!survivingChapters.length) {
        return {
          format: 'B',
          sections: [],
          text: '',
          html: '',
          chapterCount: 0,
          entryCount: 0,
          warnings: warnings,
          excluded: excluded
        };
      }
      var entriesB = chapterAccessListEntries(survivingChapters, tiers || [], targetBase);
      var groupsB = chapterAccessListGroups(entriesB);
      var sectionsB = groupsB.map(function (g) {
        return {
          audienceSlug: g.entries[0] ? g.entries[0].slug : '',
          audienceName: g.audience,
          audienceRank: g.tierRank,
          heading: 'Unlocked for ' + g.audience + ':',
          entries: g.entries
        };
      });
      return {
        format: 'B',
        sections: sectionsB,
        text: chapterAccessListText(entriesB),
        html: chapterAccessListHtml(entriesB),
        chapterCount: entriesB.length,
        entryCount: entriesB.length,
        warnings: warnings,
        excluded: excluded
      };
    }

    // Format A: sections ordered highest rank down, entries sorted descending by reading_position
    var sectionsA = Array.from(effectiveByAudience.values())
      .sort(function (a, b) { return b.audienceRank - a.audienceRank; })
      .map(function (bucket) {
        var entries = Array.from(bucket.chapters.values()).sort(function (a, b) {
          var diff = b.readingPosition - a.readingPosition;
          if (diff !== 0) return diff;
          return String(a.chapterId).localeCompare(String(b.chapterId));
        });
        return {
          audienceSlug: bucket.audienceSlug,
          audienceName: bucket.audienceName,
          audienceRank: bucket.audienceRank,
          heading: 'New for ' + bucket.audienceName + ':',
          entries: entries
        };
      })
      .filter(function (s) { return s.entries.length > 0; });

    var textA = sectionsA.map(function (sec) {
      var lines = sec.entries.map(function (e) {
        return '- [' + escapeMarkdownLinkTitle(e.title) + '](' + e.url + ')';
      });
      return sec.heading + '\n' + lines.join('\n');
    }).join('\n\n');

    var htmlA = sectionsA.map(function (sec) {
      var items = sec.entries.map(function (e) {
        return '<li><a href="' + escapeHtmlStr(e.url) + '">' + escapeHtmlStr(e.title) + '</a></li>';
      }).join('');
      return '<p><strong>' + escapeHtmlStr(sec.heading) + '</strong></p><ul>' + items + '</ul>';
    }).join('');

    var totalEntries = sectionsA.reduce(function (sum, s) { return sum + s.entries.length; }, 0);
    return {
      format: 'A',
      sections: sectionsA,
      text: textA,
      html: htmlA,
      chapterCount: survivingChapterIds.size,
      entryCount: totalEntries,
      warnings: warnings,
      excluded: excluded
    };
  }

  async function copyChapterAccessList(chapters, tiers) {
    var published = (chapters || []).filter(function (c) { return c.is_published; });
    if (!published.length) {
      window.StudioUI.toast('Select at least one published chapter first.', 'warn');
      return false;
    }
    try {
      var entries = chapterAccessListEntries(published, tiers || [], readerBaseUrl());
      var plain = chapterAccessListText(entries);
      var html = chapterAccessListHtml(entries);
      var ok = await window.StudioUI.copyToClipboard(plain, html);
      window.StudioUI.toast(ok ? 'Copied access list for ' + entries.length + ' chapter' + (entries.length === 1 ? '' : 's') + '.' : 'Clipboard access denied.', ok ? 'success' : 'error');
      return ok;
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not format access list.', 'error', 4800);
      return false;
    }
  }

  // --------------------------------------------------------------------------
  // Chapter Readiness & Embedded Media Tier Checks + Story Issues Detection
  // --------------------------------------------------------------------------
  function extractEmbeddedReferences(html) {
    var src = String(html || '');
    var mediaPostIds = [];
    var galleryIds = [];
    var seenMedia = new Set();
    var seenGallery = new Set();

    var mpRe = /data-media-post-id\s*=\s*["']([^"']+)["']/gi;
    var m;
    while ((m = mpRe.exec(src)) !== null) {
      var id = String(m[1] || '').trim();
      if (id && !seenMedia.has(id)) {
        seenMedia.add(id);
        mediaPostIds.push(id);
      }
    }

    var galRe = /data-gallery-ids\s*=\s*["']([^"']+)["']/gi;
    while ((m = galRe.exec(src)) !== null) {
      String(m[1] || '').split(',').forEach(function (part) {
        var gid = part.trim();
        if (gid && !seenGallery.has(gid)) {
          seenGallery.add(gid);
          galleryIds.push(gid);
        }
      });
    }
    return { mediaPostIds: mediaPostIds, galleryIds: galleryIds };
  }

  function isMatureGalleryImage(img) {
    if (!img) return false;
    var tags = Array.isArray(img.image_tags) ? img.image_tags : [];
    return tags.some(function (t) {
      return /^(nsfw|nsfw-extreme|r18|18\+|mature|explicit)$/i.test(String(t || '').trim());
    });
  }

  function checkChapterReadiness(chapter, targetTierRank, mediaPosts, galleryImages, tiers, opts) {
    var options = opts || {};
    var ch = chapter || {};
    var rank = Number(targetTierRank || 0);
    var warnings = [];
    var tierById = new Map();
    (tiers || []).forEach(function (t) { if (t && t.id) tierById.set(t.id, t); });

    // 1. Empty body check
    var words = countWords(ch.content || '');
    if (words === 0) {
      warnings.push({
        code: 'empty_body',
        severity: 'warning',
        message: 'Chapter body is empty (0 words).'
      });
    }

    // 2. Placeholder title check
    var title = String(ch.title || '').trim();
    if (!title || /^(untitled(\s+chapter)?|chapter\s+\d+\s*|new chapter|draft)$/i.test(title)) {
      warnings.push({
        code: 'placeholder_title',
        severity: 'warning',
        message: 'Title "' + (title || '(blank)') + '" looks like a placeholder.'
      });
    }

    // 3. Unsaved edits check
    if (options.unsavedChanges) {
      warnings.push({
        code: 'unsaved_edits',
        severity: 'warning',
        message: 'You have unsaved prose edits in the editor. Save prose first if you want them published.'
      });
    }

    // 4. Embedded Media Post & Gallery checks
    var refs = extractEmbeddedReferences(ch.content || '');
    var mpById = new Map();
    (mediaPosts || []).forEach(function (p) { if (p && p.id) mpById.set(p.id, p); });

    refs.mediaPostIds.forEach(function (postId) {
      var post = mpById.get(postId);
      if (!post) {
        warnings.push({
          code: 'embedded_media_missing',
          severity: 'warning',
          message: 'Embedded Media Post (' + postId.slice(0, 8) + '…) was not found in lookup.'
        });
        return;
      }
      if (!post.is_published) {
        warnings.push({
          code: 'embedded_media_unpublished',
          severity: 'warning',
          message: 'Embedded Media Post "' + post.title + '" is still a draft and will stay hidden from readers.'
        });
      }
      var postBaseTier = post.required_tier_id ? tierById.get(post.required_tier_id) : null;
      var postBaseRank = postBaseTier ? rankOf(postBaseTier) : 0;
      var highestReqRank = postBaseRank;
      var highestReqName = postBaseTier ? postBaseTier.name : '';
      var needsRegistered = false;

      var items = Array.isArray(post.items) ? post.items : [];
      items.forEach(function (it) {
        var aud = it.studio_audience || it.audience || 'public';
        if (aud === 'registered') needsRegistered = true;
        var itemTierId = it.required_tier_id || (aud === 'paid' ? post.required_tier_id : null);
        if (itemTierId) {
          var t = tierById.get(itemTierId);
          var r = t ? rankOf(t) : 0;
          if (r > highestReqRank) {
            highestReqRank = r;
            highestReqName = t ? t.name : 'higher tier';
          }
        }
      });

      if (highestReqRank > rank) {
        warnings.push({
          code: 'embedded_media_higher_tier',
          severity: 'warning',
          message: 'Embedded Media Post "' + post.title + '" requires ' + (highestReqName || ('rank ' + highestReqRank)) + ', which is stricter than this chapter (rank ' + rank + ').'
        });
      } else if (needsRegistered && rank === 0) {
        warnings.push({
          code: 'embedded_media_registered_only',
          severity: 'info',
          message: 'Embedded Media Post "' + post.title + '" contains Signed-in-only items while this chapter is Public.'
        });
      }
    });

    var galById = new Map();
    (galleryImages || []).forEach(function (g) { if (g && g.id) galById.set(g.id, g); });

    var unpublishedGalCount = 0;
    var matureGalMismatchCount = 0;
    refs.galleryIds.forEach(function (gid) {
      var img = galById.get(gid);
      if (!img) return;
      if (!img.is_published) unpublishedGalCount += 1;
      // Mature gallery images require paid subscriber tier (rank >= 10; rank 5 pass cannot unlock mature gallery)
      if (isMatureGalleryImage(img) && rank < 10) matureGalMismatchCount += 1;
    });

    if (unpublishedGalCount > 0) {
      warnings.push({
        code: 'embedded_gallery_unpublished',
        severity: 'warning',
        message: unpublishedGalCount + ' embedded Gallery image' + (unpublishedGalCount === 1 ? ' is' : 's are') + ' unpublished.'
      });
    }
    if (matureGalMismatchCount > 0) {
      warnings.push({
        code: 'embedded_gallery_higher_tier',
        severity: 'warning',
        message: matureGalMismatchCount + ' embedded mature Gallery image' + (matureGalMismatchCount === 1 ? ' requires' : 's require') + ' a paid subscriber tier (rank 10+), stricter than this chapter.'
      });
    }

    return {
      ok: warnings.length === 0,
      warnings: warnings,
      embeddedMediaPostIds: refs.mediaPostIds,
      embeddedGalleryIds: refs.galleryIds
    };
  }

  function detectStoryIssues(chapters, tiers, schedules, batches) {
    var list = (chapters || []).slice().sort(function (a, b) { return positionOf(a) - positionOf(b); });
    var tierById = new Map();
    (tiers || []).forEach(function (t) { if (t && t.id) tierById.set(t.id, t); });

    var issues = [];
    var chapterIssueMap = new Map();
    function addChapterIssue(chId, issue) {
      issues.push(issue);
      if (!chId) return;
      if (!chapterIssueMap.has(chId)) chapterIssueMap.set(chId, []);
      chapterIssueMap.get(chId).push(issue);
    }

    // 1. Invalid mature tiers & inactive tiers & duplicate display_number
    var dispGroups = new Map();
    var maxPubPos = 0;
    list.forEach(function (ch) {
      if (ch.is_published && positionOf(ch) > maxPubPos) maxPubPos = positionOf(ch);

      var tier = ch.required_tier_id ? tierById.get(ch.required_tier_id) : null;
      if (ch.required_tier_id && (!tier || tier.is_active === false)) {
        addChapterIssue(ch.id, {
          code: 'inactive_tier',
          severity: 'error',
          chapterId: ch.id,
          message: formatChapterDisplayTitle(ch) + ' points to a missing or inactive tier.'
        });
      } else if (ch.is_nsfw && (!ch.required_tier_id || rankOf(tier) < 5)) {
        addChapterIssue(ch.id, {
          code: 'invalid_mature_tier',
          severity: 'error',
          chapterId: ch.id,
          message: formatChapterDisplayTitle(ch) + ' is Mature (18+) without an active tier (minimum Mature Access Pass).'
        });
      }

      var disp = displayNumberOf(ch);
      if (disp) {
        if (!dispGroups.has(disp)) dispGroups.set(disp, []);
        dispGroups.get(disp).push(ch);
      }
    });

    dispGroups.forEach(function (group, disp) {
      if (group.length > 1) {
        var issue = {
          code: 'duplicate_display_number',
          severity: 'warning',
          displayNumber: disp,
          chapterIds: group.map(function (c) { return c.id; }),
          message: 'Duplicate display number "' + disp + '" appears on ' + group.length + ' chapters (' + group.map(function (c) { return c.title || ('pos ' + positionOf(c)); }).join(', ') + ').'
        };
        issues.push(issue);
        group.forEach(function (c) {
          if (!chapterIssueMap.has(c.id)) chapterIssueMap.set(c.id, []);
          chapterIssueMap.get(c.id).push(issue);
        });
      }
    });

    // 2. Reading-order tier gaps among published standard chapters + mid-story draft gaps
    var prevStd = null;
    list.forEach(function (ch) {
      if (!ch.is_published && positionOf(ch) < maxPubPos) {
        addChapterIssue(ch.id, {
          code: 'unpublished_draft_gap',
          severity: 'warning',
          chapterId: ch.id,
          message: 'Draft "' + formatChapterDisplayTitle(ch) + '" (pos ' + positionOf(ch) + ') sits before later published chapters.'
        });
      }
      if (ch.is_published && (ch.release_behavior || 'standard') === 'standard') {
        var tier = ch.required_tier_id ? tierById.get(ch.required_tier_id) : null;
        var effPaidRank = (!tier || rankOf(tier) < 10) ? 0 : rankOf(tier);
        if (prevStd && prevStd.effPaidRank > effPaidRank) {
          var gapIssue = {
            code: 'reading_order_gap',
            severity: 'warning',
            chapterId: ch.id,
            earlierChapterId: prevStd.chapter.id,
            message: 'Reading-order gap: ' + formatChapterDisplayTitle(prevStd.chapter) + ' (' + prevStd.tierName + ') is stricter than following ' + formatChapterDisplayTitle(ch) + ' (' + (tier ? tier.name : 'Public') + ').'
          };
          issues.push(gapIssue);
          [prevStd.chapter.id, ch.id].forEach(function (cid) {
            if (!chapterIssueMap.has(cid)) chapterIssueMap.set(cid, []);
            chapterIssueMap.get(cid).push(gapIssue);
          });
        }
        prevStd = { chapter: ch, effPaidRank: effPaidRank, tierName: tier ? tier.name : 'Public' };
      }
    });

    // 3. Conflicted/failed schedules
    (schedules || []).forEach(function (sch) {
      if (sch && (sch.status === 'needs_review' || sch.status === 'failed')) {
        addChapterIssue(sch.chapter_id, {
          code: 'schedule_' + sch.status,
          severity: 'error',
          chapterId: sch.chapter_id,
          scheduleId: sch.id,
          message: 'Schedule needs review: ' + (sch.conflict_reason || ('Status is ' + sch.status))
        });
      }
    });

    // 4. Failed Discord deliveries
    (batches || []).forEach(function (b) {
      var anns = Array.isArray(b && b.discord_announcements) ? b.discord_announcements : (b && b.discord_announcements ? [b.discord_announcements] : []);
      anns.forEach(function (ann) {
        if (ann && ann.status === 'failed') {
          issues.push({
            code: 'discord_delivery_failed',
            severity: 'error',
            batchId: b.id,
            announcementId: ann.id,
            message: 'Discord delivery failed for "' + (b.summary_label || 'release batch') + '" (' + (ann.last_error_code || 'error') + ').'
          });
        }
      });
    });

    return { issues: issues, chapterIssueMap: chapterIssueMap };
  }

  // --------------------------------------------------------------------------
  // Date/Time & Text / Turndown Lazy Markdown Cache
  // --------------------------------------------------------------------------
  function toDatetimeLocal(value) {
    if (!value) return '';
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function estimateTokens(text) {
    return Math.ceil(String(text || '').length / 4);
  }

  function countWords(text) {
    var clean = String(text || '')
      .replace(/<div[^>]*class="[^"]*chapter-media-embed[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .trim();
    return clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  }

  function plainFromHtml(value) {
    var template = document.createElement('template');
    template.innerHTML = String(value || '');
    template.content.querySelectorAll('.chapter-media-embed').forEach(function (el) { el.remove(); });
    var blockTags = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'DL', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL']);
    var readNode = function (node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return Array.from(node.childNodes).map(readNode).join('');
      }
      if (node.tagName === 'BR') return '\n';
      if (node.tagName === 'HR') return '\n---\n';
      var content = Array.from(node.childNodes).map(readNode).join('');
      var prefix = node.tagName === 'LI' ? '- ' : '';
      return blockTags.has(node.tagName) ? prefix + content + '\n' : content;
    };
    return readNode(template.content)
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function htmlToMarkdownCached(cacheKey, rawHtml) {
    var html = String(rawHtml || '').trim();
    if (!html) return '';
    if (cacheKey && markdownCache.has(cacheKey)) {
      var hit = markdownCache.get(cacheKey);
      if (hit.html === html) return hit.md;
    }
    var md = '';
    if (typeof window.TurndownService !== 'function') {
      md = plainFromHtml(html);
    } else {
      var td = new window.TurndownService({
        headingStyle: 'atx',
        emDelimiter: '*',
        strongDelimiter: '**',
        bulletListMarker: '-',
        codeBlockStyle: 'fenced',
        fence: '```'
      });
      td.addRule('stripMediaEmbed', {
        filter: function (node) { return node.classList && node.classList.contains('chapter-media-embed'); },
        replacement: function () { return ''; }
      });
      td.addRule('contextImage', {
        filter: 'img',
        replacement: function () { return ''; }
      });
      td.addRule('contextSystemBox', {
        filter: function (node) { return node.nodeName === 'DIV' && node.classList.contains('sys-msg-box'); },
        replacement: function (content) {
          var body = String(content || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
          return body ? '\n\n[' + body + ']\n\n' : '';
        }
      });
      td.addRule('contextUnderline', {
        filter: 'u',
        replacement: function (content) { return '<u>' + content + '</u>'; }
      });
      td.addRule('contextStrikethrough', {
        filter: ['del', 's', 'strike'],
        replacement: function (content) { return '~~' + content + '~~'; }
      });
      td.addRule('contextLineBreak', {
        filter: 'br',
        replacement: function () { return '\n'; }
      });
      td.addRule('contextSceneBreak', {
        filter: 'hr',
        replacement: function () { return '\n\n---\n\n'; }
      });
      md = td.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
    }
    if (cacheKey) markdownCache.set(cacheKey, { html: html, md: md });
    return md;
  }

  function clearMarkdownCache() {
    markdownCache.clear();
  }

  function plainToHtml(value) {
    return String(value || '')
      .split(/\n{2,}/)
      .map(function (paragraph) {
        return '<p>' + window.StudioUI.escapeHtml(paragraph).replace(/\n/g, '<br>') + '</p>';
      })
      .join('');
  }

  // --------------------------------------------------------------------------
  // OpenRouter Model Catalog (24h local cache, 8s deadline)
  // --------------------------------------------------------------------------
  async function loadOpenRouterModels(forceRefresh) {
    try {
      var list = await window.StudioDB.fetchOpenRouterModels(Boolean(forceRefresh));
      return (list || [])
        .filter(function (m) { return m && m.id; })
        .map(function (m) { return { id: m.id, name: m.name || m.id }; })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
    } catch (_) {
      return [
        { id: 'openrouter/auto', name: 'OpenRouter Auto' },
        { id: 'openrouter/free', name: 'OpenRouter Free Router' }
      ];
    }
  }

  // --------------------------------------------------------------------------
  // Webnovel Lifetime Access Keys (2-word SHA-256 via StudioDB)
  // --------------------------------------------------------------------------
  function getWebnovelPassTier(tiers) {
    var list = tiers || (window.StudioState && window.StudioState.tiers) || [];
    return list.find(function (t) { return t.slug === 'webnovel-pass'; }) || null;
  }

  async function generateMaturePassCode(opts) {
    var tier = getWebnovelPassTier();
    if (!tier) throw new Error('The Mature Access Pass tier (webnovel-pass) is not configured.');
    return window.StudioDB.createTwoWordAccessKey({
      tier_id: tier.id,
      label: (opts && opts.label) || 'Webnovel lifetime',
      campaign: (opts && opts.campaign) || 'Webnovel',
      max_uses: Math.max(1, parseInt(opts && opts.max_uses, 10) || 1),
      entitlement_duration_days: null
    });
  }

  // --------------------------------------------------------------------------
  // Test Account Override Modal (get_writer_test_account_tier / set_writer_test_account_tier)
  // --------------------------------------------------------------------------
  function openTestAccountModal() {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG && window.SUBSCRIPTION_SITE_CONFIG.writerTestAccount;
    var h = window.StudioUI.h;
    if (!cfg || !cfg.enabled) {
      window.StudioUI.toast('Test account tools are not enabled for this site.', 'info');
      return;
    }

    var labels = Object.assign({}, cfg.tiers || {}, { 'webnovel-pass': 'Mature Access Pass' });
    var currentVal = h('strong', null, 'Loading…');
    var normalVal = h('strong', null, 'Loading…');
    var statusEl = h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'Checking current access…');
    var select = h('select', { className: 'studio-select', disabled: true });
    Object.keys(labels).forEach(function (slug) {
      select.appendChild(h('option', { value: slug }, labels[slug]));
    });

    var saveBtn = h('button', { type: 'button', className: 'btn story sm', disabled: true }, 'Apply tier');
    var restoreBtn = h('button', { type: 'button', className: 'btn ghost sm', disabled: true }, 'Restore normal');
    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gap: '3px' } },
        h('span', { style: { fontWeight: '600', color: 'var(--text)' } }, cfg.label || 'Testing account'),
        h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, cfg.accountEmail || '')
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '12px', borderRadius: 'var(--r-md)', background: 'var(--elev-1)', border: '1px solid var(--line)' } },
        h('div', { style: { display: 'grid', gap: '2px' } }, h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, 'Effective tier'), currentVal),
        h('div', { style: { display: 'grid', gap: '2px' } }, h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, 'Normal membership'), normalVal)
      ),
      h('label', { className: 'field-label' }, 'Preview reader as tier', select),
      statusEl
    );

    var busy = false;
    var data = null;

    function sync() {
      currentVal.textContent = data ? (labels[data.effective_slug] || data.effective_slug || 'Unknown') : 'Unavailable';
      normalVal.textContent = data ? (labels[data.normal_slug] || data.normal_slug || 'Unknown') : 'Unavailable';
      if (data && data.effective_slug) select.value = data.effective_slug;
      select.disabled = busy || !data;
      saveBtn.disabled = busy || !data;
      restoreBtn.disabled = busy || !(data && data.override_active);
    }

    async function load() {
      busy = true;
      sync();
      try {
        var res = await window.StudioDB.getTestAccountTier();
        if (!res || (cfg.accountEmail && res.account_email !== cfg.accountEmail)) {
          throw new Error('Testing account verification failed.');
        }
        data = res;
        statusEl.style.color = 'var(--muted)';
        statusEl.textContent = data.override_active ? 'Test tier override is active.' : 'Using normal membership access.';
      } catch (err) {
        data = null;
        statusEl.style.color = 'var(--bad)';
        statusEl.textContent = (err && (err.code === 'PGRST202' || err.code === '42883'))
          ? 'Unavailable until the test account migration is applied.'
          : ((err && err.message) || 'Could not load test account access.');
      } finally {
        busy = false;
        sync();
      }
    }

    async function applySlug(slug) {
      if (busy || !data) return;
      if (window.StudioState && window.StudioState.saveOutcomeUncertain) {
        window.StudioUI.toast('Save unconfirmed — reload Studio before changing test account tier.', 'error');
        return;
      }
      busy = true;
      statusEl.style.color = 'var(--muted)';
      statusEl.textContent = slug ? 'Applying tier override…' : 'Restoring normal tier…';
      sync();
      try {
        var res = await window.StudioDB.setTestAccountTier(slug);
        if (res && typeof res === 'object') data = res;
        else await load();
        window.StudioUI.toast(slug ? 'Test account set to ' + (labels[slug] || slug) + '.' : 'Test account restored to normal access.', 'success');
        statusEl.textContent = slug ? 'Test tier override is active.' : 'Using normal membership access.';
      } catch (err) {
        statusEl.style.color = 'var(--bad)';
        statusEl.textContent = (err && err.message) || 'Could not update test account tier.';
        window.StudioUI.toast(statusEl.textContent, 'error');
      } finally {
        busy = false;
        sync();
      }
    }

    saveBtn.addEventListener('click', function () { applySlug(select.value); });
    restoreBtn.addEventListener('click', function () { applySlug(null); });

    window.StudioUI.openModal({
      title: 'Test Account Tier Override',
      bodyNode: body,
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Close');
        },
        function () { return restoreBtn; },
        function () { return saveBtn; }
      ]
    });

    load();
  }

  // --------------------------------------------------------------------------
  // Chapter Scratchpad Save / Delete helpers with revision & single-flight lock
  // --------------------------------------------------------------------------
  async function saveScratchpadNote(noteId, payload, startRevision) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) throw new Error('Save unconfirmed — reload Studio before saving notes.');
    if (st.notesSaveInFlight) throw new Error('A note save is already in progress.');
    st.notesSaveInFlight = true;
    try {
      var saved = await window.StudioDB.saveScratchpad(noteId || null, payload);
      var idx = st.scratchpads.findIndex(function (n) { return n.id === saved.id; });
      if (idx >= 0) st.scratchpads[idx] = saved;
      else st.scratchpads.push(saved);
      var stale = startRevision != null && st.notesRevision !== startRevision;
      st.notesDirty = stale;
      return { saved: saved, stale: stale };
    } finally {
      st.notesSaveInFlight = false;
    }
  }

  async function deleteScratchpadNote(noteId) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) throw new Error('Save unconfirmed — reload Studio before deleting notes.');
    if (st.notesSaveInFlight) throw new Error('Wait for the current note save to finish before deleting.');
    await window.StudioDB.deleteScratchpad(noteId);
    st.scratchpads = st.scratchpads.filter(function (n) { return n.id !== noteId; });
    st.notesDirty = false;
    return true;
  }

  // --------------------------------------------------------------------------
  // Shared Release Receipt, Arrangement & Schedule Modals (Chapters + Editor)
  // --------------------------------------------------------------------------
  function defaultScheduleLocalValue() {
    var d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    d.setHours(20, 0, 0, 0);
    return toDatetimeLocal(d.toISOString());
  }

  function formatCountdown(isoTarget) {
    if (!isoTarget) return '';
    var ms = Date.parse(isoTarget) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return '0:00';
    var sec = Math.ceil(ms / 1000);
    var mins = Math.floor(sec / 60);
    var rem = sec % 60;
    return mins + ':' + String(rem).padStart(2, '0');
  }

  async function triggerDiscordAction(announcementId, action, onUpdated) {
    var UI = window.StudioUI;
    var DB = window.StudioDB;
    if (window.StudioState && window.StudioState.saveOutcomeUncertain) {
      UI.toast('Save unconfirmed — reload Studio first.', 'error');
      return { ok: false };
    }
    try {
      var rpcRes = await DB.requestDiscordAnnouncementAction(announcementId, action);
      if (!rpcRes || rpcRes.ok === false) {
        UI.toast((rpcRes && (rpcRes.message || rpcRes.error)) || 'Discord action rejected.', 'warn');
        return rpcRes || { ok: false };
      }
      if (action === 'cancel') {
        UI.toast('Discord announcement canceled.', 'info');
      } else {
        var disp = await DB.invokeChapterReleaseDispatcher({
          action: action,
          announcement_id: announcementId
        });
        if (disp && disp.not_deployed) {
          UI.toast('Discord action queued in DB (' + action + '). Deploy chapter-release-dispatcher to dispatch immediately.', 'info', 4800);
        } else if (disp && disp.ok) {
          UI.toast('Discord ' + action.replace('_', ' ') + ' completed.', 'success');
        } else {
          UI.toast((disp && disp.message) || 'Discord action queued; dispatcher returned a warning.', 'warn', 4500);
        }
      }
      if (typeof onUpdated === 'function') await onUpdated();
      return { ok: true, rpc: rpcRes };
    } catch (err) {
      UI.toast((err && err.message) || 'Discord action failed.', 'error');
      return { ok: false, error: err };
    }
  }

  function showReleaseReceiptModal(result, story, opts) {
    var options = opts || {};
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var DB = window.StudioDB;
    var st = window.StudioState;
    if (!result || !result.ok) return null;

    var gains = Array.isArray(result.reader_gains) ? result.reader_gains : [];
    var movements = Array.isArray(result.chapter_movements) ? result.chapter_movements : [];
    var discordId = result.discord_announcement_id || null;
    var discordStatus = result.discord_status || null;

    var statusNote = h('div', { className: 'receipt-meta' },
      h('span', { className: 'status-pill', dataset: { status: 'published' } }, result.status === 'already_applied' ? 'Already applied' : 'Committed'),
      h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11.5px' } }, movements.length + ' chapter' + (movements.length === 1 ? '' : 's') + ' updated'),
      discordStatus ? h('span', { className: 'status-pill', dataset: { status: discordStatus === 'paused' ? 'archived' : 'active' } }, 'Discord: ' + discordStatus.replace('_', ' ')) : null
    );

    var gainsList = gains.length
      ? h('div', { className: 'receipt-gains-list' }, gains.map(function (g) {
          return h('div', { className: 'receipt-gain-row' },
            h('strong', null, g.audience_name),
            h('span', { className: 'studio-muted' }, '+' + g.chapter_count + ' (' + (g.chapters || []).map(function (c) {
              return c.display_number ? ('Ch. ' + c.display_number) : (c.title || ('#' + c.reading_position));
            }).join(', ') + ')')
          );
        }))
      : h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12px' } }, 'No new reader unlocks in this batch.');

    var body = h('div', { className: 'release-receipt-body' },
      h('p', { style: { margin: 0, fontWeight: '600', color: 'var(--text)' } }, result.summary_label || 'Release committed'),
      statusNote,
      gainsList
    );

    var buttons = [
      function (finish) {
        return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish('close'); } }, 'Done');
      }
    ];

    if (result.batch_id) {
      buttons.push(function () {
        return h('button', {
          type: 'button',
          className: 'btn story sm',
          onClick: async function () {
            try {
              var batches = await DB.listReleaseBatches(story.id, 30);
              var live = await DB.listChapters(story.id);
              var batch = batches.find(function (b) { return b.id === result.batch_id; });
              if (!batch) return UI.toast('Could not find release batch in history.', 'warn');
              var formatted = formatCombinedReleaseAccessList([batch], live, st.tiers || [], { format: 'A' });
              if (!formatted.text) return UI.toast('No live audience gains to copy.', 'warn');
              var copied = await UI.copyToClipboard(formatted.text, formatted.html);
              if (copied) {
                await DB.updateReleaseBatchPostingStatus([batch.id], 'copied').catch(function () {});
                UI.toast('Copied Format A access list (' + formatted.entryCount + ' entries).', 'success');
                if (typeof options.onRefresh === 'function') await options.onRefresh();
              } else {
                UI.toast('Clipboard access denied.', 'error');
              }
            } catch (err) {
              UI.toast((err && err.message) || 'Could not copy access list.', 'error');
            }
          }
        }, 'Copy access list');
      });
    }

    if (discordId && (discordStatus === 'pending_grace' || discordStatus === 'paused')) {
      buttons.push(function () {
        var btn = h('button', {
          type: 'button',
          className: 'btn gold sm',
          onClick: async function () {
            btn.disabled = true;
            await triggerDiscordAction(discordId, 'send_now', options.onRefresh);
            btn.textContent = 'Dispatched';
          }
        }, 'Send Discord now');
        return btn;
      });
      buttons.push(function () {
        var btn = h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: async function () {
            btn.disabled = true;
            await triggerDiscordAction(discordId, 'cancel', options.onRefresh);
            btn.textContent = 'Discord canceled';
          }
        }, 'Cancel Discord');
        return btn;
      });
    }

    if (result.batch_id) {
      buttons.push(function (finish) {
        return h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          onClick: async function () {
            var ok = await UI.confirm({
              title: 'Undo this release?',
              message: 'Revert "' + (result.summary_label || 'this release') + '"? Readers will return to prior access, unread alerts & queued emails will be withdrawn, and any Discord announcement will be canceled or retracted.',
              confirmLabel: 'Undo release',
              danger: true
            });
            if (!ok) return;
            try {
              var undoRes = await DB.undoChapterReleaseBatch(story.id, result.batch_id);
              if (!undoRes || undoRes.ok === false) {
                UI.toast((undoRes && undoRes.message) || 'Could not undo release.', 'error', 4800);
                return;
              }
              UI.toast('Release undone (' + (undoRes.restored_count || 0) + ' chapters restored).', 'info');
              finish('undone');
              if (typeof options.onRefresh === 'function') await options.onRefresh();
            } catch (err) {
              UI.toast((err && err.message) || 'Undo failed.', 'error');
            }
          }
        }, 'Undo');
      });
    }

    return UI.openModal({
      title: 'Release Receipt',
      wide: true,
      bodyNode: body,
      buttons: buttons
    });
  }

  function computeReorderedIds(allChapters, movingIds, placement, anchorChapterId) {
    var movingSet = new Set(movingIds);
    var ordered = (allChapters || []).slice().sort(function (a, b) { return positionOf(a) - positionOf(b); });
    var movingBlock = ordered.filter(function (c) { return movingSet.has(c.id); }).map(function (c) { return c.id; });
    var remaining = ordered.filter(function (c) { return !movingSet.has(c.id); }).map(function (c) { return c.id; });
    if (!movingBlock.length) return ordered.map(function (c) { return c.id; });

    if (placement === 'start') return movingBlock.concat(remaining);
    if (placement === 'end') return remaining.concat(movingBlock);

    var idx = remaining.indexOf(anchorChapterId);
    if (idx < 0) return remaining.concat(movingBlock);
    var insertAt = placement === 'before' ? idx : idx + 1;
    return remaining.slice(0, insertAt).concat(movingBlock, remaining.slice(insertAt));
  }

  function openMoveDestinationModal(movingIds, allChapters, onApply) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var movingSet = new Set(Array.isArray(movingIds) ? movingIds : [movingIds]);
    var ordered = (allChapters || []).slice().sort(function (a, b) { return positionOf(a) - positionOf(b); });
    var targets = ordered.filter(function (c) { return !movingSet.has(c.id); });

    var placement = 'after';
    var selectedAnchorId = targets.length ? targets[targets.length - 1].id : '';
    var searchQuery = '';

    var searchInput = h('input', {
      type: 'search',
      className: 'studio-input',
      placeholder: 'Search destination by display #, position, or title…'
    });
    var placementSelect = h('select', { className: 'studio-select' },
      h('option', { value: 'before' }, 'Before selected chapter'),
      h('option', { value: 'after', selected: true }, 'After selected chapter'),
      h('option', { value: 'start' }, 'Start of story (Position 1)'),
      h('option', { value: 'end' }, 'End of story (Last position)')
    );
    var listWrap = h('div', { className: 'move-target-list' });

    function renderTargets() {
      listWrap.innerHTML = '';
      var needsAnchor = placement === 'before' || placement === 'after';
      listWrap.style.display = needsAnchor ? '' : 'none';
      searchInput.disabled = !needsAnchor;
      if (!needsAnchor) return;

      var q = searchQuery.trim().toLowerCase();
      var matches = targets.filter(function (c) {
        if (!q) return true;
        var hay = ('#' + positionOf(c) + ' ch ' + displayNumberOf(c) + ' ' + (c.title || '')).toLowerCase();
        return hay.includes(q);
      });
      if (!matches.length) {
        listWrap.appendChild(h('div', { className: 'studio-muted', style: { padding: '14px', fontSize: '12px', textAlign: 'center' } }, 'No matching chapters.'));
        return;
      }
      matches.forEach(function (c) {
        var active = c.id === selectedAnchorId;
        listWrap.appendChild(h('button', {
          type: 'button',
          className: 'move-target-row' + (active ? ' is-selected' : ''),
          onClick: function () {
            selectedAnchorId = c.id;
            renderTargets();
          }
        },
          h('span', { className: 'studio-mono', style: { color: 'var(--brand)', minWidth: '46px' } }, '#' + positionOf(c)),
          h('span', { className: 'studio-mono studio-muted', style: { minWidth: '48px' } }, displayNumberOf(c) ? ('Ch.' + displayNumberOf(c)) : '—'),
          h('span', { style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.title || 'Untitled'),
          h('span', { className: 'status-pill', dataset: { status: c.is_published ? 'published' : 'draft' } }, c.is_published ? 'Live' : 'Draft')
        ));
      });
    }

    searchInput.addEventListener('input', function () {
      searchQuery = searchInput.value;
      renderTargets();
    });
    placementSelect.addEventListener('change', function () {
      placement = placementSelect.value;
      renderTargets();
    });
    renderTargets();

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12.5px' } },
        'Moving ' + movingSet.size + ' chapter' + (movingSet.size === 1 ? '' : 's') + '. Access tiers, publication status, titles, and notifications are never changed by moving.'
      ),
      h('label', { className: 'field-label' }, 'Placement', placementSelect),
      searchInput,
      listWrap
    );

    UI.openModal({
      title: movingSet.size > 1 ? 'Move ' + movingSet.size + ' chapters together' : 'Move chapter to…',
      bodyNode: body,
      focusTarget: searchInput,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              if ((placement === 'before' || placement === 'after') && !selectedAnchorId) {
                UI.toast('Choose a destination chapter first.', 'warn');
                return;
              }
              var nextIds = computeReorderedIds(ordered, Array.from(movingSet), placement, selectedAnchorId);
              finish(true);
              if (typeof onApply === 'function') await onApply(nextIds);
            }
          }, 'Apply move');
        }
      ]
    });
  }

  function openInsertChapterModal(story, anchorChapter, placement, onInserted) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var DB = window.StudioDB;
    var st = window.StudioState;
    if (!story) return;

    var place = placement || 'after';
    var anchorDisp = anchorChapter ? displayNumberOf(anchorChapter) : '';
    var suggestedDisp = '';
    if (anchorDisp && /^\d+$/.test(anchorDisp) && place === 'after') {
      suggestedDisp = anchorDisp + '.5';
    }
    var titleInput = h('input', {
      type: 'text',
      className: 'studio-input',
      value: place === 'before' || place === 'after' ? 'Interlude' : 'Untitled Chapter',
      placeholder: 'Chapter title…'
    });
    var dispInput = h('input', {
      type: 'text',
      className: 'studio-input',
      value: suggestedDisp,
      placeholder: 'Optional display number (e.g. 30.5, 31 Part I, or blank)'
    });
    var openEditorCheck = h('input', { type: 'checkbox', checked: true });

    var desc = anchorChapter
      ? ('Insert a new draft ' + place + ' "' + formatChapterDisplayTitle(anchorChapter) + '" (pos #' + positionOf(anchorChapter) + '). Existing published display numbers and titles stay untouched.')
      : ('Insert a new draft at the ' + place + ' of the story.');

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12.5px' } }, desc),
      h('label', { className: 'field-label' }, 'Title', titleInput),
      h('label', { className: 'field-label' }, 'Display number (optional)', dispInput),
      h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, openEditorCheck, 'Open new draft in Editor')
    );

    UI.openModal({
      title: 'Insert chapter ' + place,
      bodyNode: body,
      focusTarget: titleInput,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              if (st.saveOutcomeUncertain) return UI.toast('Save unconfirmed — reload Studio first.', 'error');
              var btn = this;
              btn.disabled = true;
              btn.textContent = 'Inserting…';
              try {
                var fp = await DB.computeStoryReleaseFingerprint(story.id);
                var res = await DB.insertChapterAtPosition(
                  story.id,
                  anchorChapter ? anchorChapter.id : null,
                  place,
                  titleInput.value.trim() || 'Untitled Chapter',
                  fp,
                  dispInput.value.trim() || null,
                  {}
                );
                if (res && res.error === 'stale_preview') {
                  UI.toast('Chapter list changed in another tab — refreshed. Please try inserting again.', 'warn', 4500);
                  await loadStoryChaptersAndNotes(story.id);
                  finish(false);
                  if (typeof onInserted === 'function') await onInserted(null);
                  return;
                }
                if (!res || res.ok === false) {
                  throw new Error((res && res.message) || 'Could not insert chapter.');
                }
                await loadStoryChaptersAndNotes(story.id);
                UI.toast('Inserted draft at position #' + res.reading_position + '.', 'success');
                finish(true);
                if (typeof onInserted === 'function') await onInserted(res);
                if (openEditorCheck.checked && res.chapter_id) {
                  window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(res.chapter_id));
                }
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Insert draft';
                UI.toast((err && err.message) || 'Could not insert chapter.', 'error');
              }
            }
          }, 'Insert draft');
        }
      ]
    });
  }

  function openScheduleModal(story, initialChapter, existingSchedule, onSaved) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var DB = window.StudioDB;
    var st = window.StudioState;
    if (!story) return;

    var allChapters = (st.chapters || []).slice().sort(function (a, b) { return positionOf(a) - positionOf(b); });
    var chosenChapterId = (existingSchedule && existingSchedule.chapter_id)
      || (initialChapter && initialChapter.id)
      || (allChapters.find(function (c) { return c.is_published && c.required_tier_id; }) || allChapters[0] || {}).id
      || '';

    var chSelect = h('select', { className: 'studio-select' }, allChapters.map(function (c) {
      var label = '#' + positionOf(c) + ' · ' + formatChapterDisplayTitle(c) + (c.is_published ? ' (Live)' : ' (Draft)');
      return h('option', { value: c.id, selected: c.id === chosenChapterId }, label);
    }));
    if (existingSchedule) chSelect.disabled = true;

    var kindLabel = h('div', { className: 'status-pill', dataset: { status: 'active' } });
    var targetTierSelect = h('select', { className: 'studio-select' });
    var advanceSelect = h('select', { className: 'studio-select' },
      h('option', { value: 'none', selected: !existingSchedule || existingSchedule.advance_mode === 'none' }, 'Target chapter only (no cascade)'),
      h('option', { value: 'paid_only', selected: existingSchedule && existingSchedule.advance_mode === 'paid_only' }, 'Drop + advance paid subscribers (+1)'),
      h('option', { value: 'all', selected: existingSchedule && existingSchedule.advance_mode === 'all' }, 'Drop + advance all audiences (+1)')
    );
    var releaseAtInput = h('input', {
      type: 'datetime-local',
      className: 'studio-input',
      value: existingSchedule && existingSchedule.release_at
        ? toDatetimeLocal(existingSchedule.release_at)
        : defaultScheduleLocalValue()
    });
    var timerCheck = h('input', { type: 'checkbox', checked: !existingSchedule || existingSchedule.show_reader_timer !== false });
    var discordCheck = h('input', { type: 'checkbox', checked: !existingSchedule || existingSchedule.announce_discord !== false });
    var conflictNote = existingSchedule && existingSchedule.conflict_reason
      ? h('div', { className: 'warn-banner' }, 'Conflict reason: ' + existingSchedule.conflict_reason)
      : null;
    var helperNote = h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '11.5px' } });

    function refreshTargetOptions() {
      var ch = allChapters.find(function (c) { return c.id === chSelect.value; });
      targetTierSelect.innerHTML = '';
      if (!ch) return;
      var kind = ch.is_published ? 'tier_drop' : 'publish_draft';
      kindLabel.textContent = kind === 'tier_drop' ? 'Scheduled Tier Drop' : 'Scheduled Draft Publish';
      timerCheck.disabled = kind !== 'tier_drop';
      if (kind !== 'tier_drop') timerCheck.checked = false;

      var curTier = ch.required_tier_id ? st.getTier(ch.required_tier_id) : null;
      var curRank = curTier ? rankOf(curTier) : 0;
      var choices = st.getChapterSelectableTiers(Boolean(ch.is_nsfw));
      if (kind === 'tier_drop') {
        choices = choices.filter(function (t) { return rankOf(t) < curRank; });
      }
      if (!choices.length) {
        targetTierSelect.appendChild(h('option', { value: '__none__' }, 'No lower audience available'));
        helperNote.textContent = kind === 'tier_drop'
          ? 'This chapter is already at its minimum audience (' + (ch.is_nsfw ? 'Mature Access Pass' : 'Public') + ').'
          : 'No selectable audience found.';
        return;
      }
      // Default to next tier down for tier_drop (e.g. Evil -> Nemesis), or Evil surplus for publish_draft
      var defaultTargetId = existingSchedule ? (existingSchedule.target_tier_id || '') : (
        kind === 'tier_drop'
          ? (choices[choices.length - 1].id || '')
          : (choices[choices.length - 1].id || '')
      );
      choices.slice().reverse().forEach(function (t) {
        var val = t.id || '';
        targetTierSelect.appendChild(h('option', { value: val, selected: val === defaultTargetId }, t.displayLabel || t.name));
      });
      helperNote.textContent = kind === 'tier_drop'
        ? 'Bound strictly to this chapter ID (never substitutes another chapter if rearranged). Shows personalized countdown timers to readers when checked.'
        : 'Draft stays hidden from readers until the scheduled release time.';
    }

    chSelect.addEventListener('change', refreshTargetOptions);
    refreshTargetOptions();

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      conflictNote,
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
        h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Schedule type'),
        kindLabel
      ),
      h('label', { className: 'field-label' }, 'Chapter', chSelect),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Target audience', targetTierSelect),
        h('label', { className: 'field-label' }, 'Release time (local)', releaseAtInput)
      ),
      h('label', { className: 'field-label' }, 'Cascade behavior', advanceSelect),
      h('div', { style: { display: 'grid', gap: '6px' } },
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, timerCheck, 'Show personalized countdown timer to readers'),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, discordCheck, 'Queue Discord announcement on release')
      ),
      helperNote
    );

    var buttons = [
      function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Close'); }
    ];

    if (existingSchedule && existingSchedule.id && ['pending', 'needs_review', 'failed'].includes(existingSchedule.status)) {
      buttons.push(function (finish) {
        return h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          onClick: async function () {
            try {
              await DB.cancelChapterReleaseSchedule(existingSchedule.id);
              UI.toast('Schedule canceled.', 'info');
              finish(true);
              if (typeof onSaved === 'function') await onSaved();
            } catch (err) {
              UI.toast((err && err.message) || 'Could not cancel schedule.', 'error');
            }
          }
        }, 'Cancel schedule');
      });
    }

    buttons.push(function (finish) {
      return h('button', {
        type: 'button',
        className: 'btn story sm',
        onClick: async function () {
          if (st.saveOutcomeUncertain) return UI.toast('Save unconfirmed — reload Studio first.', 'error');
          var ch = allChapters.find(function (c) { return c.id === chSelect.value; });
          if (!ch) return UI.toast('Select a chapter.', 'warn');
          if (targetTierSelect.value === '__none__') return UI.toast('No valid lower target tier for this chapter.', 'warn');
          if (!releaseAtInput.value) return UI.toast('Choose a release date and time.', 'warn');
          var iso = new Date(releaseAtInput.value).toISOString();
          var kind = ch.is_published ? 'tier_drop' : 'publish_draft';
          var btn = this;
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await DB.upsertChapterReleaseSchedule({
              story_id: story.id,
              chapter_id: ch.id,
              schedule_kind: kind,
              target_tier_id: targetTierSelect.value || null,
              release_at: iso,
              advance_mode: advanceSelect.value,
              show_reader_timer: kind === 'tier_drop' ? timerCheck.checked : false,
              announce_discord: discordCheck.checked,
              schedule_id: existingSchedule ? existingSchedule.id : null
            });
            UI.toast('Schedule saved.', 'success');
            finish(true);
            if (typeof onSaved === 'function') await onSaved();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Save schedule';
            UI.toast((err && err.message) || 'Could not save schedule.', 'error', 4800);
          }
        }
      }, existingSchedule ? 'Update schedule' : 'Save schedule');
    });

    UI.openModal({
      title: existingSchedule ? 'Edit scheduled release' : 'Schedule chapter release',
      bodyNode: body,
      buttons: buttons
    });
  }

  // --------------------------------------------------------------------------
  // Ensure Chapters + Scratchpads + Policy + Batches + Schedules are loaded
  // --------------------------------------------------------------------------
  async function loadStoryChaptersAndNotes(storyId) {
    var st = window.StudioState;
    if (!storyId) {
      st.chapters = [];
      st.scratchpads = [];
      st.storyPolicy = null;
      st.releaseBatches = [];
      st.chapterSchedules = [];
      return { chapters: [], scratchpads: [] };
    }
    var rev = ++st.storyLoadRevision;
    var results = await Promise.all([
      window.StudioDB.listChapters(storyId),
      window.StudioDB.getStoryAccessPolicy(storyId).catch(function () { return null; }),
      window.StudioDB.listReleaseBatches(storyId, 50).catch(function () { return []; }),
      window.StudioDB.listChapterSchedules(storyId).catch(function () { return []; })
    ]);
    var chapters = results[0] || [];
    if (rev !== st.storyLoadRevision || storyId !== st.activeStoryId) {
      return { chapters: st.chapters, scratchpads: st.scratchpads, stale: true };
    }
    var ids = chapters.map(function (c) { return c.id; });
    var scratchpads = ids.length ? await window.StudioDB.listScratchpads(ids) : [];
    if (rev !== st.storyLoadRevision || storyId !== st.activeStoryId) {
      return { chapters: st.chapters, scratchpads: st.scratchpads, stale: true };
    }
    st.chapters = chapters;
    st.scratchpads = scratchpads;
    st.storyPolicy = results[1] || null;
    st.releaseBatches = results[2] || [];
    st.chapterSchedules = results[3] || [];
    return {
      chapters: chapters,
      scratchpads: scratchpads,
      policy: st.storyPolicy,
      releaseBatches: st.releaseBatches,
      chapterSchedules: st.chapterSchedules,
      stale: false
    };
  }

  function applyCensorshipIfReady(text, isHtml) {
    if (window.StudioWriterEditor && typeof window.StudioWriterEditor.applyCensorship === 'function') {
      return window.StudioWriterEditor.applyCensorship(text, isHtml);
    }
    return text;
  }

  window.StudioWriterWorkbench = {
    rankOf: rankOf,
    positionOf: positionOf,
    displayNumberOf: displayNumberOf,
    formatChapterDisplayTitle: formatChapterDisplayTitle,
    readerBaseUrl: readerBaseUrl,
    buildReaderChapterUrl: buildReaderChapterUrl,
    writerAudience: writerAudience,
    chapterAccessListEntries: chapterAccessListEntries,
    chapterAccessListGroups: chapterAccessListGroups,
    chapterAccessListText: chapterAccessListText,
    chapterAccessListHtml: chapterAccessListHtml,
    formatCombinedReleaseAccessList: formatCombinedReleaseAccessList,
    copyChapterAccessList: copyChapterAccessList,
    extractEmbeddedReferences: extractEmbeddedReferences,
    checkChapterReadiness: checkChapterReadiness,
    detectStoryIssues: detectStoryIssues,
    toDatetimeLocal: toDatetimeLocal,
    estimateTokens: estimateTokens,
    countWords: countWords,
    plainFromHtml: plainFromHtml,
    htmlToMarkdownCached: htmlToMarkdownCached,
    clearMarkdownCache: clearMarkdownCache,
    plainToHtml: plainToHtml,
    loadOpenRouterModels: loadOpenRouterModels,
    getWebnovelPassTier: getWebnovelPassTier,
    generateMaturePassCode: generateMaturePassCode,
    openTestAccountModal: openTestAccountModal,
    saveScratchpadNote: saveScratchpadNote,
    deleteScratchpadNote: deleteScratchpadNote,
    loadStoryChaptersAndNotes: loadStoryChaptersAndNotes,
    applyCensorship: applyCensorshipIfReady,
    formatCountdown: formatCountdown,
    triggerDiscordAction: triggerDiscordAction,
    showReleaseReceiptModal: showReleaseReceiptModal,
    computeReorderedIds: computeReorderedIds,
    openMoveDestinationModal: openMoveDestinationModal,
    openInsertChapterModal: openInsertChapterModal,
    openScheduleModal: openScheduleModal
  };
}());
