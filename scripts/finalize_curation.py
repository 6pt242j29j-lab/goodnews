from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from scripts.refresh_stories import (
    COMPONENT_NAMES,
    MAX_POOL_STORIES,
    hash_story_pool,
    render_curation_markdown,
    write_curation_audit,
)


def load_json(path: Path) -> dict:
    value = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(value, dict):
        raise ValueError(f'{path} must contain an object')
    return value


def validate_pool(pool: dict) -> list[object]:
    if pool.get('version') != 1 or not isinstance(pool.get('stories'), list):
        raise ValueError('Story pool is invalid')
    ids: list[object] = []
    urls: set[str] = set()
    required = ('id', 'headline', 'date', 'source', 'sourceUrl', 'body', 'countries', 'photoColor')
    for story in pool['stories']:
        if not isinstance(story, dict) or any(key not in story for key in required):
            raise ValueError('Story pool contains incomplete stories')
        if any(key.startswith('_') for key in story):
            raise ValueError('Story pool contains internal fields')
        story_id = story['id']
        if isinstance(story_id, bool) or not isinstance(story_id, (str, int)):
            raise ValueError('Story pool contains an invalid ID')
        if not isinstance(story['sourceUrl'], str) or not story['sourceUrl'].startswith('https://'):
            raise ValueError('Story pool contains an invalid source URL')
        if not isinstance(story['body'], list) or not all(isinstance(paragraph, str) for paragraph in story['body']):
            raise ValueError('Story pool contains an invalid body')
        if not isinstance(story['countries'], list) or not all(isinstance(country, str) for country in story['countries']):
            raise ValueError('Story pool contains invalid countries')
        if story_id in ids or story['sourceUrl'] in urls:
            raise ValueError('Story pool contains duplicate stories')
        ids.append(story_id)
        urls.add(story['sourceUrl'])
    return ids


def finalize_curation(audit_path: Path, pool_path: Path, report_path: Path) -> int:
    audit = load_json(audit_path)
    if (
        audit.get('version') != 2
        or audit.get('reviewComplete') is not True
        or audit.get('status') != 'pending'
        or not isinstance(audit.get('stories'), list)
    ):
        raise ValueError('Curation audit is not ready for finalization')

    expected_ids: set[object] = set()
    seen_ids: set[object] = set()
    for story in audit['stories']:
        if not isinstance(story, dict):
            raise ValueError('Curation audit contains an invalid story')
        story_id = story.get('id')
        if story_id in seen_ids:
            raise ValueError('Curation audit contains duplicate IDs')
        seen_ids.add(story_id)
        components = story.get('components')
        if not isinstance(components, dict) or set(components) != set(COMPONENT_NAMES):
            raise ValueError('Curation audit must contain all 10 components')
        if any(type(components.get(name)) is not bool for name in COMPONENT_NAMES):
            raise ValueError('Curation components must be booleans')
        preliminary = all(components[name] is True for name in COMPONENT_NAMES[:9])
        if story.get('preliminaryEligible') is not preliminary:
            raise ValueError('Preliminary curation result does not match its components')
        if not isinstance(story.get('reviewReason'), str):
            raise ValueError('Curation audit contains an invalid review reason')
        if preliminary:
            expected_ids.add(story_id)

    preserve_pool = audit.get('preservePool')
    existing_pool_ids = audit.get('existingPoolIds')
    expected_pool_hash = audit.get('expectedPoolHash')
    if (
        type(preserve_pool) is not bool
        or not isinstance(existing_pool_ids, list)
        or not isinstance(expected_pool_hash, str)
        or len(expected_pool_hash) != 64
        or preserve_pool == bool(expected_ids)
    ):
        raise ValueError('Curation audit has invalid pool preservation data')

    pool = load_json(pool_path)
    pool_ids = validate_pool(pool)
    if hash_story_pool(pool['stories']) != expected_pool_hash:
        raise ValueError('Story pool content does not match the curation audit')
    if len(pool_ids) > MAX_POOL_STORIES:
        raise ValueError('Story pool exceeds the 500-story limit')
    if preserve_pool:
        if pool_ids != existing_pool_ids:
            raise ValueError('Story pool changed while all candidates were rejected')
    elif not expected_ids.issubset(pool_ids):
        raise ValueError('Story pool does not match the preliminary curation results')

    for story in audit['stories']:
        story['components']['publication'] = True
        story['eligible'] = all(story['components'][name] is True for name in COMPONENT_NAMES)
    audit['ci'] = {'python': True, 'node': True, 'build': True}
    audit['status'] = 'complete'
    write_curation_audit(audit_path, audit)

    temporary = report_path.with_suffix(report_path.suffix + '.tmp')
    temporary.write_text(render_curation_markdown(audit), encoding='utf-8')
    temporary.replace(report_path)
    return sum(story['eligible'] is True for story in audit['stories'])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--audit', type=Path, required=True)
    parser.add_argument('--pool', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        eligible = finalize_curation(args.audit, args.pool, args.report)
    except Exception as error:
        print(f'Error: {error}', file=sys.stderr)
        return 1
    print(eligible)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
