from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from typing import Iterable
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

UTC = timezone.utc
EMOJI_PATTERN = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\u2190-\u21FF\u2B00-\u2BFF\uFE00-\uFE0F\u200D]')
TRACKING_PARAMETERS = {'fbclid', 'gclid', 'mc_cid', 'mc_eid'}


@dataclass(frozen=True)
class Source:
    name: str
    url: str
    language: str
    category: str
    allowed_hosts: tuple[str, ...]
    terms_url: str
    summary_max_chars: int


class TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.ignored_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        normalized = tag.lower()
        if normalized in {'script', 'style'}:
            self.ignored_depth += 1
        if normalized in {'p', 'div', 'br', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'}:
            self.parts.append(' ')

    def handle_endtag(self, tag: str) -> None:
        normalized = tag.lower()
        if normalized in {'script', 'style'} and self.ignored_depth:
            self.ignored_depth -= 1
        if normalized in {'p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'}:
            self.parts.append(' ')

    def handle_data(self, data: str) -> None:
        if not self.ignored_depth:
            self.parts.append(data)


def clean_text(value: str | None, max_chars: int | None = None) -> str:
    parser = TextExtractor()
    parser.feed(value or '')
    parser.close()
    text = unescape(''.join(parser.parts))
    text = EMOJI_PATTERN.sub('', text)
    text = re.sub(r'[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', text)
    text = ' '.join(text.split())
    if max_chars is not None and len(text) > max_chars:
        shortened = text[:max_chars + 1]
        if ' ' in shortened:
            shortened = shortened.rsplit(' ', 1)[0]
        text = shortened.rstrip(' ,;:.') + '…'
    return text


def canonicalize_url(value: str, allowed_hosts: tuple[str, ...]) -> str:
    parts = urlsplit(unescape(value.strip()))
    host = (parts.hostname or '').lower()
    if parts.scheme != 'https' or host not in allowed_hosts:
        raise ValueError('Unsupported story URL')
    query = [
        (key, val) for key, val in parse_qsl(parts.query, keep_blank_values=True)
        if not key.lower().startswith('utm_') and key.lower() not in TRACKING_PARAMETERS
    ]
    path = parts.path.rstrip('/') or '/'
    return urlunsplit(('https', allowed_hosts[0], path, urlencode(query), ''))


def parse_date(value: str) -> datetime:
    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def load_sources(path: Path) -> list[Source]:
    raw = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(raw, list) or not raw:
        raise ValueError('No approved sources configured')
    sources = []
    for item in raw:
        source = Source(
            name=item['name'],
            url=item['url'],
            language=item['language'],
            category=item['category'],
            allowed_hosts=tuple(item['allowedHosts']),
            terms_url=item['termsUrl'],
            summary_max_chars=int(item.get('summaryMaxChars', 500)),
        )
        if not source.url.startswith('https://') or not source.terms_url.startswith('https://'):
            raise ValueError('Source and terms URLs must use HTTPS')
        if source.language not in {'nl', 'en'} or source.category != 'science':
            raise ValueError('Unsupported source language or category')
        if not source.allowed_hosts or source.summary_max_chars < 1 or source.summary_max_chars > 500:
            raise ValueError('Invalid source host or summary limit')
        sources.append(source)
    return sources


def fetch_text(url: str) -> str:
    request = Request(
        url,
        headers={
            'User-Agent': 'GoodNewsCandidateBot/1.0 (+https://github.com/6pt242j29j-lab/goodnews)',
            'Accept': 'application/rss+xml, application/xml, text/xml',
        },
    )
    with urlopen(request, timeout=20) as response:
        raw = response.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError('Feed exceeds the 2 MB safety limit')
    return raw.decode('utf-8', 'replace')


def parse_feed(
    xml_text: str,
    source: Source,
    now: datetime,
    max_age_hours: int = 24,
) -> list[tuple[datetime, dict]]:
    root = ET.fromstring(xml_text)
    if root.tag.lower() != 'rss':
        raise ValueError('Only RSS 2.0 feeds are supported')
    candidates: list[tuple[datetime, dict]] = []
    for item in root.findall('./channel/item'):
        title = clean_text(item.findtext('title'), 200)
        link = item.findtext('link') or item.findtext('guid') or ''
        published_text = item.findtext('pubDate') or item.findtext('date') or ''
        if not title or not link or not published_text:
            continue
        try:
            url = canonicalize_url(link, source.allowed_hosts)
            published = parse_date(published_text)
        except (TypeError, ValueError):
            continue
        age = now - published
        if age < timedelta(minutes=-5) or age > timedelta(hours=max_age_hours):
            continue
        summary = clean_text(item.findtext('description'), source.summary_max_chars)
        slug = re.sub(r'[^a-z0-9]+', '-', source.name.lower()).strip('-')
        story = {
            'id': f'{slug}-{sha256(url.encode("utf-8")).hexdigest()[:16]}',
            'headline': title,
            'date': published.date().isoformat(),
            'source': source.name,
            'sourceUrl': url,
            'body': [summary] if summary else [],
            'countries': ['Global'],
            'photoColor': '#DDE8D5',
            'language': source.language,
            'category': source.category,
        }
        candidates.append((published, story))
    return candidates


def select_candidates(
    candidates: Iterable[tuple[datetime, dict]],
    existing_urls: set[str],
    max_stories: int,
) -> list[dict]:
    seen = set(existing_urls)
    selected = []
    for _, story in sorted(candidates, key=lambda candidate: candidate[0], reverse=True):
        url = story['sourceUrl']
        if url in seen:
            continue
        seen.add(url)
        selected.append(story)
        if len(selected) >= max_stories:
            break
    return selected


def read_existing_urls(path: Path) -> set[str]:
    if not path.exists():
        return set()
    pool = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(pool, dict) or pool.get('version') != 1 or not isinstance(pool.get('stories'), list):
        raise ValueError('Existing story pool is invalid')
    return {
        story['sourceUrl']
        for story in pool['stories']
        if isinstance(story, dict) and isinstance(story.get('sourceUrl'), str)
    }


def read_seen_urls(path: Path) -> set[str]:
    if not path.exists():
        return set()
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, dict) or data.get('version') != 1 or not isinstance(data.get('urls'), list):
        raise ValueError('Seen URL data is invalid')
    return {url for url in data['urls'] if isinstance(url, str)}


def write_seen_urls(path: Path, candidates: Iterable[tuple[datetime, dict]]) -> None:
    data = {
        'version': 1,
        'urls': sorted({story['sourceUrl'] for _, story in candidates}),
    }
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)


def write_pool(path: Path, stories: list[dict], now: datetime) -> None:
    pool = {
        'version': 1,
        'updatedAt': now.isoformat().replace('+00:00', 'Z'),
        'stories': stories,
    }
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(pool, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)


def run(sources_path: Path, output_path: Path, seen_path: Path, max_stories: int, max_age_hours: int) -> int:
    if max_stories < 1 or max_stories > 10:
        raise ValueError('max_stories must be between 1 and 10')
    sources = load_sources(sources_path)
    now = datetime.now(UTC)
    existing_urls = read_existing_urls(output_path) | read_seen_urls(seen_path)
    candidates: list[tuple[datetime, dict]] = []
    errors: list[str] = []
    successful_feeds = 0
    for source in sources:
        try:
            candidates.extend(parse_feed(fetch_text(source.url), source, now, max_age_hours))
            successful_feeds += 1
        except Exception as error:
            errors.append(f'{source.name}: {error}')
    if successful_feeds == 0:
        raise RuntimeError('; '.join(errors) or 'No approved sources could be loaded')
    selected = select_candidates(candidates, existing_urls, max_stories)
    for error in errors:
        print(f'Warning: {error}', file=sys.stderr)
    if not selected:
        print('No new candidates')
        return 0
    write_pool(output_path, selected, now)
    write_seen_urls(seen_path, candidates)
    print(f'Wrote {len(selected)} candidates to {output_path}')
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--sources', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--seen', type=Path, required=True)
    parser.add_argument('--max-stories', type=int, default=10)
    parser.add_argument('--max-age-hours', type=int, default=24)
    args = parser.parse_args(argv)
    try:
        return run(args.sources, args.output, args.seen, args.max_stories, args.max_age_hours)
    except Exception as error:
        print(f'Error: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
