from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts.refresh_stories import (
    MAX_POOL_STORIES,
    Source,
    canonicalize_url,
    clean_text,
    load_sources,
    merge_story_pool,
    parse_feed,
    run,
    select_candidates,
)

UTC = timezone.utc
NOW = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)
SOURCE = Source(
    name='ScienceDaily',
    url='https://www.sciencedaily.com/rss/top/science.xml',
    language='en',
    category='science',
    allowed_hosts=('www.sciencedaily.com', 'sciencedaily.com'),
    terms_url='https://www.sciencedaily.com/newsfeeds.htm',
    summary_max_chars=500,
)


def rss(items: str) -> str:
    return f'<?xml version="1.0"?><rss version="2.0"><channel>{items}</channel></rss>'


def item(title: str, link: str, published: str, description: str = '') -> str:
    return (
        f'<item><title>{title}</title><link>{link}</link>'
        f'<pubDate>{published}</pubDate><description>{description}</description></item>'
    )


def pool_story(index: int) -> dict:
    return {
        'id': f'story-{index}',
        'headline': f'Story {index}',
        'date': '2026-12-25',
        'source': 'ScienceDaily',
        'sourceUrl': f'https://www.sciencedaily.com/story-{index}',
        'body': ['Summary'],
        'countries': ['Global'],
        'photoColor': '#DDE8D5',
        'language': 'en',
        'category': 'science',
    }


class RefreshStoriesTest(unittest.TestCase):
    def test_clean_text_removes_html_and_emoji(self):
        self.assertEqual(clean_text('<p>Hello <strong>world</strong> 🌍✓</p>'), 'Hello world')

    def test_clean_text_truncates_at_a_word_boundary(self):
        result = clean_text('one two three four five', 11)
        self.assertEqual(result, 'one two…')
        self.assertLessEqual(len(result), 12)

    def test_canonical_url_removes_tracking_and_normalizes_host(self):
        url = canonicalize_url(
            'https://sciencedaily.com/releases/2026/12/story.htm?utm_source=feed&id=4#top',
            SOURCE.allowed_hosts,
        )
        self.assertEqual(url, 'https://www.sciencedaily.com/releases/2026/12/story.htm?id=4')

    def test_parse_feed_creates_attributed_text_only_stories(self):
        xml = rss(item(
            'A recovery',
            'https://www.sciencedaily.com/releases/2026/12/story.htm?utm_source=feed',
            'Fri, 25 Dec 2026 11:00:00 GMT',
            '<![CDATA[<p>Good <strong>news</strong>.</p>]]>',
        ))
        candidates = parse_feed(xml, SOURCE, NOW)
        self.assertEqual(len(candidates), 1)
        story = candidates[0][1]
        self.assertEqual(story['headline'], 'A recovery')
        self.assertEqual(story['body'], ['Good news.'])
        self.assertEqual(story['source'], 'ScienceDaily')
        self.assertEqual(story['language'], 'en')
        self.assertEqual(story['category'], 'science')
        self.assertNotIn('imageUrl', story)
        self.assertNotIn('utm_source', story['sourceUrl'])

    def test_parse_feed_skips_old_future_invalid_and_external_items(self):
        xml = rss(
            item('Old', 'https://www.sciencedaily.com/old', 'Wed, 24 Dec 2026 10:00:00 GMT')
            + item('Future', 'https://www.sciencedaily.com/future', 'Sat, 26 Dec 2026 12:00:00 GMT')
            + item('External', 'https://example.com/story', 'Fri, 25 Dec 2026 11:00:00 GMT')
            + item('', 'https://www.sciencedaily.com/missing', 'Fri, 25 Dec 2026 11:00:00 GMT')
        )
        self.assertEqual(parse_feed(xml, SOURCE, NOW), [])

    def test_select_candidates_deduplicates_and_enforces_limit(self):
        candidates = []
        for index in range(5):
            story = {'sourceUrl': f'https://www.sciencedaily.com/story-{index}'}
            candidates.append((NOW - timedelta(minutes=index), story))
        candidates.append((NOW, {'sourceUrl': 'https://www.sciencedaily.com/story-1'}))
        selected = select_candidates(
            candidates,
            {'https://www.sciencedaily.com/story-0'},
            2,
        )
        self.assertEqual(len(selected), 2)
        self.assertEqual(selected[0]['sourceUrl'], 'https://www.sciencedaily.com/story-1')
        self.assertEqual(selected[1]['sourceUrl'], 'https://www.sciencedaily.com/story-2')

    def test_merge_story_pool_deduplicates_ids_and_urls(self):
        existing = [pool_story(1)]
        new = [
            {**pool_story(2), 'sourceUrl': existing[0]['sourceUrl']},
            {**pool_story(3), 'id': existing[0]['id']},
            pool_story(4),
        ]
        merged = merge_story_pool(existing, new)
        self.assertEqual([story['id'] for story in merged], ['story-4', 'story-1'])

    def test_merge_story_pool_evicts_only_the_oldest_above_500(self):
        self.assertEqual(MAX_POOL_STORIES, 500)
        existing = [pool_story(index) for index in range(MAX_POOL_STORIES)]
        duplicate = {**pool_story(10), 'headline': 'Duplicate replacement'}
        merged = merge_story_pool(existing, [duplicate, pool_story(500)])
        self.assertEqual(len(merged), MAX_POOL_STORIES)
        self.assertEqual(merged[0]['id'], 'story-500')
        self.assertEqual(merged[-1]['id'], 'story-498')
        self.assertNotIn('story-499', {story['id'] for story in merged})
        self.assertEqual(merged[11]['headline'], 'Story 10')
        self.assertEqual(len({story['id'] for story in merged}), MAX_POOL_STORIES)
        self.assertEqual(len({story['sourceUrl'] for story in merged}), MAX_POOL_STORIES)

    def test_load_sources_rejects_an_empty_allowlist(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'sources.json'
            path.write_text('[]', encoding='utf-8')
            with self.assertRaises(ValueError):
                load_sources(path)

    def test_repository_sources_cover_all_categories_with_unique_names(self):
        path = Path(__file__).resolve().parents[1] / 'scripts/sources.json'
        sources = load_sources(path)
        self.assertGreaterEqual(len(sources), 5)
        self.assertEqual({source.category for source in sources}, {'science', 'nature', 'people'})
        self.assertEqual(len({source.name for source in sources}), len(sources))
        self.assertTrue(all(source.terms_url.startswith('https://') for source in sources))

    def test_load_sources_rejects_an_unsupported_category(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'sources.json'
            path.write_text(json.dumps([{
                'name': SOURCE.name,
                'url': SOURCE.url,
                'language': SOURCE.language,
                'category': 'other',
                'allowedHosts': list(SOURCE.allowed_hosts),
                'termsUrl': SOURCE.terms_url,
            }]), encoding='utf-8')
            with self.assertRaises(ValueError):
                load_sources(path)

    def test_load_sources_rejects_duplicate_names(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'sources.json'
            source = {
                'name': SOURCE.name,
                'url': SOURCE.url,
                'language': SOURCE.language,
                'category': SOURCE.category,
                'allowedHosts': list(SOURCE.allowed_hosts),
                'termsUrl': SOURCE.terms_url,
            }
            path.write_text(json.dumps([source, source]), encoding='utf-8')
            with self.assertRaises(ValueError):
                load_sources(path)

    def test_failed_fetch_leaves_existing_pool_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = root / 'sources.json'
            output = root / 'stories.json'
            sources.write_text(json.dumps([{
                'name': SOURCE.name,
                'url': SOURCE.url,
                'language': SOURCE.language,
                'category': SOURCE.category,
                'allowedHosts': list(SOURCE.allowed_hosts),
                'termsUrl': SOURCE.terms_url,
                'summaryMaxChars': SOURCE.summary_max_chars,
            }]), encoding='utf-8')
            original = '{"version":1,"updatedAt":null,"stories":[]}\n'
            output.write_text(original, encoding='utf-8')
            with patch('scripts.refresh_stories.fetch_text', side_effect=OSError('offline')):
                with self.assertRaises(RuntimeError):
                    run(sources, output, root / 'seen.json', 10, 24)
            self.assertEqual(output.read_text(encoding='utf-8'), original)

    def test_run_limits_candidates_and_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = root / 'sources.json'
            output = root / 'stories.json'
            sources.write_text(json.dumps([{
                'name': SOURCE.name,
                'url': SOURCE.url,
                'language': SOURCE.language,
                'category': SOURCE.category,
                'allowedHosts': list(SOURCE.allowed_hosts),
                'termsUrl': SOURCE.terms_url,
                'summaryMaxChars': SOURCE.summary_max_chars,
            }]), encoding='utf-8')
            output.write_text('{"version":1,"updatedAt":null,"stories":[]}\n', encoding='utf-8')
            current = datetime.now(UTC)
            xml = rss(''.join(
                item(
                    f'Story {index}',
                    f'https://www.sciencedaily.com/story-{index}',
                    format_datetime(current - timedelta(minutes=index)),
                    'Short summary',
                )
                for index in range(12)
            ))
            with patch('scripts.refresh_stories.fetch_text', return_value=xml):
                self.assertEqual(run(sources, output, root / 'seen.json', 10, 24), 0)
                pool = json.loads(output.read_text(encoding='utf-8'))
                self.assertEqual(pool['version'], 1)
                self.assertEqual(len(pool['stories']), 10)
                self.assertEqual(len({story['id'] for story in pool['stories']}), 10)
                self.assertTrue(all(story['body'] == ['Short summary'] for story in pool['stories']))
                before = output.read_text(encoding='utf-8')
                seen_before = (root / 'seen.json').read_text(encoding='utf-8')
                self.assertEqual(len(json.loads(seen_before)['urls']), 12)
                self.assertEqual(run(sources, output, root / 'seen.json', 10, 24), 0)
                self.assertEqual(output.read_text(encoding='utf-8'), before)
                self.assertEqual((root / 'seen.json').read_text(encoding='utf-8'), seen_before)


if __name__ == '__main__':
    unittest.main()
