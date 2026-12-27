from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts.refresh_stories import (
    ReviewError,
    Source,
    parse_feed,
    render_review_markdown,
    request_review,
    review_candidates,
    run,
    validate_reviews,
)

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
                {'id': stories[0]['id'], 'keep': True, 'reason': 'Habitat restoration is constructive'},
                {'id': stories[1]['id'], 'keep': False, 'reason': 'Warning is not good news'},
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
            self.assertEqual(payload['response_format']['type'], 'json_schema')
            self.assertTrue(payload['response_format']['json_schema']['strict'])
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
                {'id': story['id'], 'keep': False, 'reason': 'Not suitable'}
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
            {'id': 'a', 'keep': True, 'reason': 'Good'},
            {'id': 'b', 'keep': False, 'reason': 'Not good'},
        ]
        cases = {
            'unknown ID': {'reviews': [valid[0], {'id': 'x', 'keep': True, 'reason': 'Unknown'}]},
            'duplicate ID': {'reviews': [valid[0], valid[0]]},
            'missing ID': {'reviews': [valid[0]]},
            'extra top-level key': {'reviews': valid, 'extra': True},
            'invalid keep': {'reviews': [{'id': 'a', 'keep': 'yes', 'reason': 'Good'}, valid[1]]},
            'empty reason': {'reviews': [{'id': 'a', 'keep': True, 'reason': ' '}, valid[1]]},
            'long reason': {'reviews': [{'id': 'a', 'keep': True, 'reason': 'x' * 281}, valid[1]]},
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
        first = {'reviews': [{'id': 'a', 'keep': True, 'reason': 'Good'}]}
        second = {'reviews': [{'id': 'b', 'keep': False, 'reason': 'Not good'}]}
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
        invalid = {'reviews': [{'id': 'unknown', 'keep': True, 'reason': 'Unknown'}]}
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
            first = {'reviews': [{'id': stories[0]['id'], 'keep': True, 'reason': 'Good'}]}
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

    def test_markdown_report_escapes_pipes_and_newlines(self):
        entries = [{
            'candidate': {
                'headline': 'A | title',
                'source': 'Science | Daily',
                'sourceUrl': 'https://www.sciencedaily.com/story_(1)',
            },
            'keep': True,
            'reason': 'First line\nSecond | <b>reason</b>',
        }]
        markdown = render_review_markdown(entries)
        self.assertIn('A \\| title', markdown)
        self.assertIn('Science \\| Daily', markdown)
        self.assertIn('First line Second \\| &lt;b&gt;reason&lt;/b&gt;', markdown)
        self.assertIn('story_%281%29', markdown)
        self.assertEqual(len(markdown.splitlines()), 3)


if __name__ == '__main__':
    unittest.main()
