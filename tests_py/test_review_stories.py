from datetime import datetime, timedelta, timezone
from copy import deepcopy
from dataclasses import replace
from email.utils import format_datetime
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts.refresh_stories import (
    COMPONENT_NAMES,
    MAX_POOL_STORIES,
    ReviewError,
    Source,
    build_curation_audit,
    build_curation_entries,
    hash_story_pool,
    parse_feed,
    public_story,
    render_curation_markdown,
    request_review,
    review_candidates,
    run,
    validate_reviews,
)
from scripts.finalize_curation import finalize_curation

UTC = timezone.utc
SOURCE = Source(
    name='ScienceDaily',
    url='https://www.sciencedaily.com/rss/top/science.xml',
    language='en',
    category='science',
    allowed_hosts=('www.sciencedaily.com', 'sciencedaily.com'),
    terms_url='https://www.sciencedaily.com/newsfeeds.htm',
    summary_max_chars=500,
)
EMPTY_POOL = '{"version":1,"updatedAt":null,"stories":[]}\n'


def rss(items: str) -> str:
    return f'<?xml version="1.0"?><rss version="2.0"><channel>{items}</channel></rss>'


def item(title: str, link: str, published: str, description: str) -> str:
    return (
        f'<item><title>{title}</title><link>{link}</link>'
        f'<pubDate>{published}</pubDate><description>{description}</description></item>'
    )


def review_xml() -> str:
    current = datetime.now(UTC)
    return rss(
        item(
            'Positive recovery',
            'https://www.sciencedaily.com/positive',
            format_datetime(current),
            'Habitat restoration is working',
        )
        + item(
            'Severe warning',
            'https://www.sciencedaily.com/warning',
            format_datetime(current - timedelta(minutes=1)),
            'A dangerous warning',
        )
    )


def write_sources(root: Path) -> Path:
    path = root / 'sources.json'
    path.write_text(json.dumps([{
        'name': SOURCE.name,
        'url': SOURCE.url,
        'language': SOURCE.language,
        'category': SOURCE.category,
        'allowedHosts': list(SOURCE.allowed_hosts),
        'termsUrl': SOURCE.terms_url,
        'summaryMaxChars': SOURCE.summary_max_chars,
    }]), encoding='utf-8')
    return path


def api_opener(reviews: list[dict], calls: list[tuple[object, int]]):
    def open_request(request: object, timeout: int):
        calls.append((request, timeout))
        content = json.dumps({'reviews': reviews})
        envelope = json.dumps({'choices': [{'message': {'content': content}}]}).encode('utf-8')
        return io.BytesIO(envelope)
    return open_request


def sequence_api_opener(payloads: list[dict], calls: list[tuple[object, int]]):
    def open_request(request: object, timeout: int):
        calls.append((request, timeout))
        content = json.dumps(payloads[len(calls) - 1])
        envelope = json.dumps({'choices': [{'message': {'content': content}}]}).encode('utf-8')
        return io.BytesIO(envelope)
    return open_request


def candidate(story_id: str = 'story-id') -> dict:
    return {
        'id': story_id,
        'headline': 'Headline',
        'body': ['Summary'],
        'sourceUrl': 'https://www.sciencedaily.com/story',
    }


def reviewed(story: dict, keep: bool = True, safe_topic: bool = True) -> dict:
    return {
        'candidate': story,
        'keep': keep,
        'safe_topic': safe_topic,
        'reason': 'Review reason',
    }


def bank_story(story_id: str) -> dict:
    return {
        'id': story_id,
        'headline': f'Headline {story_id}',
        'date': '2026-12-25',
        'source': 'ScienceDaily',
        'sourceUrl': f'https://www.sciencedaily.com/{story_id}',
        'body': ['Summary'],
        'countries': ['Global'],
        'photoColor': '#DDE8D5',
        'language': 'en',
        'category': 'science',
    }


class ReviewStoriesTest(unittest.TestCase):
    def test_review_filters_pool_and_writes_complete_markdown_report(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = write_sources(root)
            output = root / 'stories.json'
            seen = root / 'seen.json'
            report = root / 'review.md'
            output.write_text(EMPTY_POOL, encoding='utf-8')
            xml = review_xml()
            stories = [story for _, story in parse_feed(xml, SOURCE, datetime.now(UTC))]
            reviews = [
                {'id': stories[0]['id'], 'keep': True, 'safe_topic': True, 'reason': 'Habitat restoration is constructive'},
                {'id': stories[1]['id'], 'keep': False, 'safe_topic': True, 'reason': 'Warning is not good news'},
            ]
            calls = []
            with patch('scripts.refresh_stories.fetch_text', return_value=xml):
                result = run(
                    sources,
                    output,
                    seen,
                    10,
                    24,
                    review=True,
                    review_path=report,
                    api_key='test-key',
                    model='test-model',
                    opener=api_opener(reviews, calls),
                )
            self.assertEqual(result, 0)
            pool = json.loads(output.read_text(encoding='utf-8'))
            self.assertEqual([story['headline'] for story in pool['stories']], ['Positive recovery'])
            self.assertNotIn('review', pool['stories'][0])
            self.assertNotIn('reviewReason', pool['stories'][0])
            self.assertNotIn('_publishedAt', pool['stories'][0])
            audit = json.loads((root / 'curation-audit.json').read_text(encoding='utf-8'))
            self.assertEqual(audit['status'], 'pending')
            self.assertEqual(len(audit['stories']), 2)
            self.assertEqual(len(audit['stories'][0]['components']), 10)
            self.assertEqual(len(json.loads(seen.read_text(encoding='utf-8'))['urls']), 2)
            markdown = report.read_text(encoding='utf-8')
            self.assertIn('Positive recovery', markdown)
            self.assertIn('Severe warning', markdown)
            self.assertIn('Behouden', markdown)
            self.assertIn('Afgewezen', markdown)
            self.assertIn('Habitat restoration is constructive', markdown)
            self.assertIn('Warning is not good news', markdown)
            self.assertIn('[ScienceDaily](https://www.sciencedaily.com/positive)', markdown)
            self.assertEqual(len(calls), 1)
            request, timeout = calls[0]
            self.assertEqual(timeout, 30)
            self.assertEqual(request.get_header('Authorization'), 'Bearer test-key')
            payload = json.loads(request.data)
            self.assertEqual(payload['model'], 'test-model')
            self.assertEqual(payload['temperature'], 0)
            self.assertEqual(payload['max_tokens'], 4_000)
            self.assertIn('never omit a candidate', payload['messages'][0]['content'])
            self.assertIn('science, nature and people news', payload['messages'][0]['content'])
            self.assertEqual(payload['response_format']['type'], 'json_schema')
            self.assertTrue(payload['response_format']['json_schema']['strict'])
            required = payload['response_format']['json_schema']['schema']['properties']['reviews']['items']['required']
            self.assertIn('safe_topic', required)
            supplied = json.loads(payload['messages'][1]['content'])['candidates']
            self.assertEqual(set(supplied[0]), {'id', 'headline', 'body', 'sourceUrl'})

    def test_all_rejected_leaves_pool_unchanged_and_marks_seen(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = write_sources(root)
            output = root / 'stories.json'
            seen = root / 'seen.json'
            report = root / 'review.md'
            output.write_text(EMPTY_POOL, encoding='utf-8')
            xml = review_xml()
            stories = [story for _, story in parse_feed(xml, SOURCE, datetime.now(UTC))]
            reviews = [
                {'id': story['id'], 'keep': False, 'safe_topic': True, 'reason': 'Not suitable'}
                for story in stories
            ]
            with patch('scripts.refresh_stories.fetch_text', return_value=xml):
                run(
                    sources,
                    output,
                    seen,
                    10,
                    24,
                    review=True,
                    review_path=report,
                    api_key='test-key',
                    model='test-model',
                    opener=api_opener(reviews, []),
                )
            self.assertEqual(output.read_text(encoding='utf-8'), EMPTY_POOL)
            self.assertEqual(len(json.loads(seen.read_text(encoding='utf-8'))['urls']), 2)
            markdown = report.read_text(encoding='utf-8')
            self.assertEqual(markdown.count('Afgewezen'), 2)
            self.assertNotIn('| Behouden |', markdown)

    def test_review_validation_rejects_invalid_ids_schema_and_reasons(self):
        candidates = [{'id': 'a'}, {'id': 'b'}]
        valid = [
            {'id': 'a', 'keep': True, 'safe_topic': True, 'reason': 'Good'},
            {'id': 'b', 'keep': False, 'safe_topic': True, 'reason': 'Not good'},
        ]
        cases = {
            'unknown ID': {'reviews': [valid[0], {'id': 'x', 'keep': True, 'safe_topic': True, 'reason': 'Unknown'}]},
            'duplicate ID': {'reviews': [valid[0], valid[0]]},
            'missing ID': {'reviews': [valid[0]]},
            'extra top-level key': {'reviews': valid, 'extra': True},
            'invalid keep': {'reviews': [{'id': 'a', 'keep': 'yes', 'safe_topic': True, 'reason': 'Good'}, valid[1]]},
            'invalid safe topic': {'reviews': [{'id': 'a', 'keep': True, 'safe_topic': 'yes', 'reason': 'Good'}, valid[1]]},
            'empty reason': {'reviews': [{'id': 'a', 'keep': True, 'safe_topic': True, 'reason': ' '}, valid[1]]},
            'long reason': {'reviews': [{'id': 'a', 'keep': True, 'safe_topic': True, 'reason': 'x' * 281}, valid[1]]},
            'extra entry key': {'reviews': [{**valid[0], 'extra': True}, valid[1]]},
        }
        for name, payload in cases.items():
            with self.subTest(name=name):
                with self.assertRaises(ReviewError):
                    validate_reviews(payload, candidates)

    def test_review_request_requires_key_and_rejects_bad_responses(self):
        def offline(request, timeout):
            raise OSError('offline')

        def invalid_json(request, timeout):
            return io.BytesIO(b'not-json')

        def invalid_content(request, timeout):
            envelope = {'choices': [{'message': {'content': []}}]}
            return io.BytesIO(json.dumps(envelope).encode('utf-8'))

        with self.assertRaises(ReviewError):
            request_review([candidate()], '', 'test-model', offline)
        for name, opener in {
            'offline': offline,
            'invalid JSON': invalid_json,
            'invalid content': invalid_content,
        }.items():
            with self.subTest(name=name):
                with self.assertRaises(ReviewError):
                    request_review([candidate()], 'test-key', 'test-model', opener)

    def test_review_api_error_leaves_pool_seen_and_report_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = write_sources(root)
            output = root / 'stories.json'
            seen = root / 'seen.json'
            report = root / 'review.md'
            output.write_text(EMPTY_POOL, encoding='utf-8')
            seen.write_text('{"version":1,"urls":[]}\n', encoding='utf-8')
            seen_before = seen.read_text(encoding='utf-8')

            def offline(request, timeout):
                raise OSError('offline')

            with patch('scripts.refresh_stories.fetch_text', return_value=review_xml()):
                with self.assertRaises(ReviewError):
                    run(
                        sources,
                        output,
                        seen,
                        10,
                        24,
                        review=True,
                        review_path=report,
                        api_key='test-key',
                        model='test-model',
                        opener=offline,
                    )
            self.assertEqual(output.read_text(encoding='utf-8'), EMPTY_POOL)
            self.assertEqual(seen.read_text(encoding='utf-8'), seen_before)
            self.assertFalse(report.exists())

    def test_missing_reviews_retry_only_missing_ids_once(self):
        candidates = [candidate('a'), candidate('b')]
        first = {'reviews': [{'id': 'a', 'keep': True, 'safe_topic': True, 'reason': 'Good'}]}
        second = {'reviews': [{'id': 'b', 'keep': False, 'safe_topic': True, 'reason': 'Not good'}]}
        calls = []
        entries = review_candidates(
            candidates,
            'test-key',
            'test-model',
            sequence_api_opener([first, second], calls),
        )
        self.assertEqual(len(calls), 2)
        first_payload = json.loads(calls[0][0].data)
        second_payload = json.loads(calls[1][0].data)
        first_ids = {
            story['id']
            for story in json.loads(first_payload['messages'][1]['content'])['candidates']
        }
        second_ids = {
            story['id']
            for story in json.loads(second_payload['messages'][1]['content'])['candidates']
        }
        self.assertEqual(first_ids, {'a', 'b'})
        self.assertEqual(second_ids, {'b'})
        self.assertEqual(first_payload['max_tokens'], 4_000)
        self.assertEqual(second_payload['max_tokens'], 4_000)
        self.assertEqual([entry['keep'] for entry in entries], [True, False])

    def test_invalid_first_review_is_not_retried(self):
        invalid = {'reviews': [{'id': 'unknown', 'keep': True, 'safe_topic': True, 'reason': 'Unknown'}]}
        calls = []
        with self.assertRaises(ReviewError):
            review_candidates(
                [candidate('a')],
                'test-key',
                'test-model',
                sequence_api_opener([invalid, {'reviews': []}], calls),
            )
        self.assertEqual(len(calls), 1)

    def test_incomplete_retry_leaves_pool_seen_and_report_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = write_sources(root)
            output = root / 'stories.json'
            seen = root / 'seen.json'
            report = root / 'review.md'
            output.write_text(EMPTY_POOL, encoding='utf-8')
            seen.write_text('{"version":1,"urls":[]}\n', encoding='utf-8')
            seen_before = seen.read_text(encoding='utf-8')
            xml = review_xml()
            stories = [story for _, story in parse_feed(xml, SOURCE, datetime.now(UTC))]
            first = {'reviews': [{'id': stories[0]['id'], 'keep': True, 'safe_topic': True, 'reason': 'Good'}]}
            second = {'reviews': []}
            calls = []
            with patch('scripts.refresh_stories.fetch_text', return_value=xml):
                with self.assertRaisesRegex(ReviewError, 'after retry'):
                    run(
                        sources,
                        output,
                        seen,
                        10,
                        24,
                        review=True,
                        review_path=report,
                        api_key='test-key',
                        model='test-model',
                        opener=sequence_api_opener([first, second], calls),
                    )
            self.assertEqual(len(calls), 2)
            self.assertEqual(output.read_text(encoding='utf-8'), EMPTY_POOL)
            self.assertEqual(seen.read_text(encoding='utf-8'), seen_before)
            self.assertFalse(report.exists())

    def test_curation_requires_constructive_and_safe_topic(self):
        story = parse_feed(review_xml(), SOURCE, datetime.now(UTC))[0][1]
        for keep, safe_topic, expected in [
            (True, True, True),
            (False, True, False),
            (True, False, False),
        ]:
            with self.subTest(keep=keep, safe_topic=safe_topic):
                entries = build_curation_entries(
                    [reviewed(story, keep=keep, safe_topic=safe_topic)],
                    set(),
                    datetime.now(UTC),
                    [SOURCE],
                )
                self.assertEqual(entries[0]['preliminary_eligible'], expected)
                self.assertEqual(entries[0]['components']['constructive'], keep)
                self.assertEqual(entries[0]['components']['safeTopic'], safe_topic)
                self.assertFalse(entries[0]['components']['publication'])
                self.assertFalse(entries[0]['eligible'])
                audit = build_curation_audit(
                    entries,
                    'test-model',
                    datetime.now(UTC),
                    expected_stories=[entry['candidate'] for entry in entries if entry['preliminary_eligible']],
                )
                self.assertEqual(audit['version'], 2)
                self.assertEqual(audit['status'], 'pending')
                self.assertTrue(audit['reviewComplete'])
                self.assertEqual(len(audit['stories'][0]['components']), 10)

    def test_deterministic_components_accept_each_matching_source_category(self):
        now = datetime.now(UTC)
        for category in ('science', 'nature', 'people'):
            with self.subTest(category=category):
                source = replace(SOURCE, category=category)
                story = parse_feed(review_xml(), source, now)[0][1]
                entries = build_curation_entries([reviewed(story)], set(), now, [source])
                self.assertTrue(entries[0]['components']['source'])
                self.assertTrue(entries[0]['components']['metadata'])
                self.assertTrue(entries[0]['preliminary_eligible'])

    def test_deterministic_components_reject_invalid_story_data(self):
        now = datetime.now(UTC)
        original = parse_feed(review_xml(), SOURCE, now)[0][1]
        cases = [
            ('source', {'sourceUrl': 'https://example.com/story'}, set()),
            ('source', {'source': 'ScienceDaily Nature'}, set()),
            ('source', {'category': 'nature'}, set()),
            ('fresh', {'_publishedAt': (now - timedelta(hours=25)).isoformat()}, set()),
            ('unique', {}, {original['sourceUrl']}),
            ('stableId', {'id': 'wrong-id'}, set()),
            ('headline', {'headline': ''}, set()),
            ('summary', {'body': []}, set()),
            ('metadata', {'photoColor': 'red'}, set()),
            ('metadata', {'category': 'other'}, set()),
        ]
        for component, changes, existing_urls in cases:
            with self.subTest(component=component):
                story = deepcopy(original)
                story.update(changes)
                entries = build_curation_entries(
                    [reviewed(story)],
                    existing_urls,
                    now,
                    [SOURCE],
                )
                self.assertFalse(entries[0]['components'][component])
                self.assertFalse(entries[0]['preliminary_eligible'])

    def test_finalize_marks_publication_and_eligibility(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            stories = [story for _, story in parse_feed(review_xml(), SOURCE, now)]
            entries = build_curation_entries(
                [reviewed(stories[0]), reviewed(stories[1], keep=False)],
                set(),
                now,
                [SOURCE],
            )
            audit = build_curation_audit(entries, 'test-model', now, expected_stories=[stories[0]])
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(audit), encoding='utf-8')
            pool_path = root / 'stories.json'
            public_story = {key: value for key, value in stories[0].items() if not key.startswith('_')}
            pool_path.write_text(json.dumps({'version': 1, 'updatedAt': None, 'stories': [public_story]}), encoding='utf-8')
            report_path = root / 'review.md'

            eligible = finalize_curation(audit_path, pool_path, report_path)

            self.assertEqual(eligible, 1)
            finalized = json.loads(audit_path.read_text(encoding='utf-8'))
            self.assertEqual(finalized['status'], 'complete')
            self.assertEqual(finalized['ci'], {'python': True, 'node': True, 'build': True})
            self.assertTrue(finalized['stories'][0]['eligible'])
            self.assertTrue(all(finalized['stories'][0]['components'].values()))
            self.assertFalse(finalized['stories'][1]['eligible'])
            self.assertFalse(finalized['stories'][1]['components']['constructive'])
            markdown = report_path.read_text(encoding='utf-8')
            self.assertIn('Naar app', markdown)
            self.assertIn('Afgewezen', markdown)
            self.assertIn('10/10', markdown)

    def test_finalize_rejects_pool_mismatch_without_writing(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            story = parse_feed(review_xml(), SOURCE, now)[0][1]
            entries = build_curation_entries([reviewed(story)], set(), now, [SOURCE])
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(build_curation_audit(entries, 'test-model', now, expected_stories=[story])), encoding='utf-8')
            before = audit_path.read_text(encoding='utf-8')
            pool_path = root / 'stories.json'
            pool_path.write_text(EMPTY_POOL, encoding='utf-8')
            report_path = root / 'review.md'

            with self.assertRaises(ValueError):
                finalize_curation(audit_path, pool_path, report_path)

            self.assertEqual(audit_path.read_text(encoding='utf-8'), before)
            self.assertFalse(report_path.exists())

    def test_finalize_allows_unchanged_pool_when_all_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            story = parse_feed(review_xml(), SOURCE, now)[0][1]
            entries = build_curation_entries([reviewed(story, keep=False)], set(), now, [SOURCE])
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(build_curation_audit(entries, 'test-model', now, [story['id']], expected_stories=[story])), encoding='utf-8')
            pool_path = root / 'stories.json'
            public_story = {key: value for key, value in story.items() if not key.startswith('_')}
            pool_path.write_text(json.dumps({'version': 1, 'updatedAt': None, 'stories': [public_story]}), encoding='utf-8')
            before = pool_path.read_text(encoding='utf-8')

            eligible = finalize_curation(audit_path, pool_path, root / 'review.md')

            self.assertEqual(eligible, 0)
            self.assertEqual(pool_path.read_text(encoding='utf-8'), before)
            finalized = json.loads(audit_path.read_text(encoding='utf-8'))
            self.assertFalse(finalized['stories'][0]['eligible'])

    def test_finalize_rejects_pool_change_when_all_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            story = parse_feed(review_xml(), SOURCE, now)[0][1]
            entries = build_curation_entries([reviewed(story, keep=False)], set(), now, [SOURCE])
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(build_curation_audit(entries, 'test-model', now, expected_stories=[])), encoding='utf-8')
            pool_path = root / 'stories.json'
            public_story = {key: value for key, value in story.items() if not key.startswith('_')}
            pool_path.write_text(json.dumps({'version': 1, 'updatedAt': None, 'stories': [public_story]}), encoding='utf-8')

            with self.assertRaises(ValueError):
                finalize_curation(audit_path, pool_path, root / 'review.md')

    def test_finalize_rejects_legacy_audit_version(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            story = parse_feed(review_xml(), SOURCE, now)[0][1]
            entries = build_curation_entries([reviewed(story)], set(), now, [SOURCE])
            audit = build_curation_audit(entries, 'test-model', now, expected_stories=[story])
            audit['version'] = 1
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(audit), encoding='utf-8')
            pool_path = root / 'stories.json'
            pool_path.write_text(json.dumps({
                'version': 1,
                'updatedAt': None,
                'stories': [public_story(story)],
            }), encoding='utf-8')

            with self.assertRaises(ValueError):
                finalize_curation(audit_path, pool_path, root / 'review.md')

    def test_finalize_rejects_existing_content_tampering(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            existing = bank_story('existing')
            new = parse_feed(review_xml(), SOURCE, now)[0][1]
            entries = build_curation_entries([reviewed(new)], set(), now, [SOURCE])
            expected = [new, existing]
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(build_curation_audit(
                entries,
                'test-model',
                now,
                [existing['id']],
                expected_stories=expected,
            )), encoding='utf-8')
            before = audit_path.read_text(encoding='utf-8')
            tampered = deepcopy(existing)
            tampered['headline'] = 'Tampered headline'
            pool_path = root / 'stories.json'
            pool_path.write_text(json.dumps({
                'version': 1,
                'updatedAt': None,
                'stories': [public_story(new), tampered],
            }), encoding='utf-8')

            with self.assertRaises(ValueError):
                finalize_curation(audit_path, pool_path, root / 'review.md')

            self.assertEqual(audit_path.read_text(encoding='utf-8'), before)
            self.assertFalse((root / 'review.md').exists())

    def test_finalize_rejects_pool_above_500(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            now = datetime.now(UTC)
            new = parse_feed(review_xml(), SOURCE, now)[0][1]
            existing = [bank_story(f'existing-{index}') for index in range(MAX_POOL_STORIES)]
            expected = [new, *existing]
            entries = build_curation_entries([reviewed(new)], set(), now, [SOURCE])
            audit_path = root / 'curation-audit.json'
            audit_path.write_text(json.dumps(build_curation_audit(
                entries,
                'test-model',
                now,
                [story['id'] for story in existing],
                expected_stories=expected,
            )), encoding='utf-8')
            pool_path = root / 'stories.json'
            pool_path.write_text(json.dumps({
                'version': 1,
                'updatedAt': None,
                'stories': [public_story(story) for story in expected],
            }), encoding='utf-8')

            with self.assertRaises(ValueError):
                finalize_curation(audit_path, pool_path, root / 'review.md')

    def test_run_appends_and_finalize_preserves_existing_story(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = write_sources(root)
            output = root / 'stories.json'
            seen = root / 'seen.json'
            report = root / 'review.md'
            audit_path = root / 'curation-audit.json'
            existing = bank_story('existing')
            output.write_text(json.dumps({'version': 1, 'updatedAt': None, 'stories': [existing]}), encoding='utf-8')
            xml = review_xml()
            stories = [story for _, story in parse_feed(xml, SOURCE, datetime.now(UTC))]
            reviews = [
                {'id': story['id'], 'keep': True, 'safe_topic': True, 'reason': 'Constructive and safe'}
                for story in stories
            ]
            with patch('scripts.refresh_stories.fetch_text', return_value=xml):
                run(
                    sources,
                    output,
                    seen,
                    10,
                    24,
                    review=True,
                    review_path=report,
                    audit_path=audit_path,
                    api_key='test-key',
                    model='test-model',
                    opener=api_opener(reviews, []),
                )

            self.assertEqual(finalize_curation(audit_path, output, report), 2)
            pool = json.loads(output.read_text(encoding='utf-8'))
            self.assertEqual(len(pool['stories']), 3)
            self.assertEqual({story['id'] for story in pool['stories'][:2]}, {story['id'] for story in stories})
            self.assertEqual(pool['stories'][2], existing)
            audit = json.loads(audit_path.read_text(encoding='utf-8'))
            self.assertEqual(audit['existingPoolIds'], ['existing'])
            self.assertEqual(audit['expectedPoolHash'], hash_story_pool(pool['stories']))

    def test_run_and_finalize_work_end_to_end_with_mocked_review(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = write_sources(root)
            output = root / 'stories.json'
            seen = root / 'seen.json'
            report = root / 'review.md'
            audit_path = root / 'curation-audit.json'
            output.write_text(EMPTY_POOL, encoding='utf-8')
            xml = review_xml()
            stories = [story for _, story in parse_feed(xml, SOURCE, datetime.now(UTC))]
            reviews = [
                {'id': story['id'], 'keep': True, 'safe_topic': True, 'reason': 'Constructive and safe'}
                for story in stories
            ]
            with patch('scripts.refresh_stories.fetch_text', return_value=xml):
                run(
                    sources,
                    output,
                    seen,
                    10,
                    24,
                    review=True,
                    review_path=report,
                    audit_path=audit_path,
                    api_key='test-key',
                    model='test-model',
                    opener=api_opener(reviews, []),
                )

            eligible = finalize_curation(audit_path, output, report)

            self.assertEqual(eligible, 2)
            pool = json.loads(output.read_text(encoding='utf-8'))
            self.assertEqual(len(pool['stories']), 2)
            self.assertTrue(all('_publishedAt' not in story for story in pool['stories']))
            audit = json.loads(audit_path.read_text(encoding='utf-8'))
            self.assertEqual(audit['status'], 'complete')
            self.assertTrue(all(story['eligible'] for story in audit['stories']))
            self.assertEqual(report.read_text(encoding='utf-8').count('Naar app'), 2)

    def test_workflow_merges_after_content_check_and_dispatches_main_runs(self):
        workflow = (Path(__file__).resolve().parents[1] / '.github/workflows/candidates.yml').read_text(encoding='utf-8')
        ci_workflow = (Path(__file__).resolve().parents[1] / '.github/workflows/ci.yml').read_text(encoding='utf-8')
        sources = json.loads((Path(__file__).resolve().parents[1] / 'scripts/sources.json').read_text(encoding='utf-8'))
        self.assertIn('branch="candidates/$day-${GITHUB_RUN_ID}"', workflow)
        self.assertIn('scripts.finalize_curation', workflow)
        self.assertIn('scripts/curation-audit.json', workflow)
        self.assertIn('git diff --exit-code', workflow)
        self.assertIn('git diff --cached --exit-code', workflow)
        self.assertIn('actions: write', workflow)
        self.assertIn('gh pr merge "$pr_url" --repo "$GITHUB_REPOSITORY" --merge', workflow)
        self.assertIn('gh workflow run ci.yml --repo "$GITHUB_REPOSITORY" --ref main', workflow)
        self.assertIn('gh workflow run deploy.yml --repo "$GITHUB_REPOSITORY" --ref main', workflow)
        self.assertIn('workflow_dispatch', ci_workflow)
        for source in sources:
            self.assertIn(source['termsUrl'], workflow)
        self.assertNotIn('gh pr checks', workflow)
        self.assertNotIn('statusCheckRollup', workflow)
        self.assertNotIn('Merge candidates after green checks', workflow)
        self.assertEqual(workflow.count('run: npm run test:python'), 1)
        self.assertEqual(workflow.count('run: npm test'), 1)
        self.assertEqual(workflow.count('run: npm run build'), 1)
        self.assertLess(workflow.index('Build application'), workflow.index('Finalize curation audit'))
        self.assertLess(workflow.index('Finalize curation audit'), workflow.index('Publish review pull request'))
        self.assertLess(workflow.index('git commit -m'), workflow.index('git diff --exit-code'))
        self.assertLess(workflow.index('git diff --exit-code'), workflow.index('git push -u origin'))
        self.assertLess(workflow.index('git push -u origin'), workflow.index('gh pr merge'))
        self.assertLess(workflow.index('gh pr merge'), workflow.index('gh workflow run ci.yml'))
        self.assertLess(workflow.index('gh workflow run ci.yml'), workflow.index('gh workflow run deploy.yml'))

    def test_markdown_report_escapes_pipes_and_newlines(self):
        audit = {
            'stories': [{
                'headline': 'A | title',
                'source': 'Science | Daily',
                'sourceUrl': 'https://www.sciencedaily.com/story_(1)',
                'components': {name: True for name in COMPONENT_NAMES},
                'preliminaryEligible': True,
                'eligible': True,
                'reviewReason': 'First line\nSecond | <b>reason</b>',
            }],
        }
        markdown = render_curation_markdown(audit)
        self.assertIn('A \\| title', markdown)
        self.assertIn('Science \\| Daily', markdown)
        self.assertIn('First line Second \\| &lt;b&gt;reason&lt;/b&gt;', markdown)
        self.assertIn('story_%281%29', markdown)
        self.assertIn('10/10', markdown)
        self.assertIn('Naar app', markdown)
        self.assertEqual(len(markdown.splitlines()), 3)


if __name__ == '__main__':
    unittest.main()
