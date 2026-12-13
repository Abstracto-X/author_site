-- Owner-run after 20261213211500. Preserve paid fallbacks and chapter text.
BEGIN;

WITH converted AS (
  UPDATE public.chapters c
  SET is_nsfw = TRUE
  FROM public.stories s, public.reader_access_tiers t
  WHERE c.story_id = s.id AND s.is_published AND c.is_published
    AND c.chapter_order < 91 AND NOT COALESCE(c.is_nsfw, FALSE)
    AND c.required_tier_id = t.id AND t.is_active AND t.tier_rank >= 10
    AND (c.public_release_at IS NULL OR c.public_release_at > now())
  RETURNING c.story_id, c.chapter_order
), raised AS (
  UPDATE public.stories s
  SET mature_code_max_chapter = 90
  WHERE s.id IN (SELECT story_id FROM converted) AND s.mature_code_max_chapter < 90
  RETURNING s.id
)
SELECT c.story_id, array_agg(c.chapter_order ORDER BY c.chapter_order) AS converted_chapters,
       bool_or(r.id IS NOT NULL) AS threshold_raised_to_90
FROM converted c LEFT JOIN raised r ON r.id = c.story_id
GROUP BY c.story_id;

COMMIT;
