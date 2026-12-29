import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { QUOTES } from '../src/data/quotes.ts'
import { STORIES } from '../src/data/stories.ts'
import {
  getNextStartIndex,
  getStoryBatch,
  getStoryPoolWithFallback,
  getStoryScrollOptions,
  isLocalStory,
  quoteToStory,
  STORIES_PER_REFRESH,
} from '../src/lib/feed.ts'
import {
  filterByLanguage,
  getStoryLanguage,
  loadStoryPool,
  MAX_STORY_POOL_SIZE,
  parseStoryPool,
  STORY_POOL_STORAGE_KEY,
} from '../src/lib/storyPool.ts'
import { getCopy } from '../src/lib/i18n.ts'
import {
  addReadStoryId,
  MAX_READ_STORIES,
  parseReadStoryIds,
} from '../src/lib/readStories.ts'
import { shareStory } from '../src/lib/share.ts'
import type { Story } from '../src/types.ts'

function makeStory(overrides: Partial<Story> = {}): Story {
  return {
    id: 'story-1',
    headline: 'Headline',
    date: '2026-12-25',
    source: 'Source',
    sourceUrl: 'https://example.com/story',
    body: ['Summary'],
    countries: ['Global'],
    photoColor: '#DDE8D5',
    ...overrides,
  }
}

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

test('the app uses a fixed batch of five stories', () => {
  const items = Array.from({ length: 20 }, (_, index) => index + 1)
  assert.equal(STORIES_PER_REFRESH, 5)
  assert.equal(getStoryBatch(items, 0, STORIES_PER_REFRESH).length, 5)
  assert.deepEqual(getStoryBatch(items, 0, 0), [])
  assert.equal(getStoryBatch(items, 0, 99).length, 20)
  assert.deepEqual(getStoryBatch(items, 0, Number.NaN), [])
})

test('small pools are supplemented to five unique stories', () => {
  const remote = makeStory({ id: 'remote', sourceUrl: 'https://example.com/remote' })
  const pool = getStoryPoolWithFallback([remote], STORIES, 'en')
  const batch = getStoryBatch(pool, 0, STORIES_PER_REFRESH)
  assert.equal(pool.length, STORIES.length + 1)
  assert.equal(batch.length, STORIES_PER_REFRESH)
  assert.equal(batch[0].id, 'remote')
  assert.equal(new Set(batch.map(story => story.id)).size, STORIES_PER_REFRESH)

  const duplicatePool = getStoryPoolWithFallback([STORIES[0]], STORIES, 'en')
  assert.equal(duplicatePool.length, STORIES.length)
  assert.equal(new Set(duplicatePool.map(story => story.id)).size, STORIES.length)
  assert.equal(
    new Set(duplicatePool.map(story => story.sourceUrl)).size,
    new Set(STORIES.map(story => story.sourceUrl)).size,
  )

  const dutchBatch = getStoryBatch(getStoryPoolWithFallback([], STORIES, 'nl'), 0, STORIES_PER_REFRESH)
  assert.equal(dutchBatch.length, STORIES_PER_REFRESH)
})

test('five localized stories do not need a fallback', () => {
  const remote = Array.from({ length: STORIES_PER_REFRESH }, (_, index) => makeStory({
    id: `remote-${index}`,
    sourceUrl: `https://example.com/remote-${index}`,
    language: 'en',
  }))
  assert.deepEqual(getStoryPoolWithFallback(remote, STORIES, 'en'), remote)
})

test('a newly opened story scrolls to its start and respects reduced motion', () => {
  assert.deepEqual(getStoryScrollOptions(false), { behavior: 'smooth', block: 'start' })
  assert.deepEqual(getStoryScrollOptions(true), { behavior: 'auto', block: 'start' })
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.ok(app.includes('storyElements.current.get(open)?.scrollIntoView'))
  assert.ok(app.includes("window.matchMedia('(prefers-reduced-motion: reduce)')"))
  assert.ok(app.includes('requestAnimationFrame'))
  assert.ok(app.includes('scroll-mt-4'))
})

test('story batches wrap through the library', () => {
  const items = Array.from({ length: 20 }, (_, index) => index + 1)
  const batch = getStoryBatch(items, 18, STORIES_PER_REFRESH)
  assert.deepEqual(batch, [19, 20, 1, 2, 3])
  assert.equal(getNextStartIndex(0, STORIES_PER_REFRESH, 20), 5)
  assert.equal(getNextStartIndex(18, STORIES_PER_REFRESH, 20), 3)
  assert.equal(getNextStartIndex(0, STORIES_PER_REFRESH, 0), 0)
  assert.deepEqual(getStoryBatch([], 0, STORIES_PER_REFRESH), [])
})

test('the library contains 20 unique stories with valid local JPEGs and credits', () => {
  assert.equal(STORIES.length, 20)
  assert.equal(new Set(STORIES.map(story => story.id)).size, 20)
  const attribution = readFileSync(new URL('../public/images/stories/ATTRIBUTION.md', import.meta.url), 'utf8')
  for (const story of STORIES) {
    assert.ok(story.sourceUrl.startsWith('https://'))
    assert.ok(story.imageUrl?.startsWith('./images/stories/'))
    assert.ok(story.imageAlt)
    assert.ok(story.imageCredit?.author)
    assert.ok(attribution.includes(story.imageCredit.author))
    const imageUrl = new URL(`../public/${story.imageUrl.slice(2)}`, import.meta.url)
    assert.ok(existsSync(imageUrl), `Missing ${story.imageUrl}`)
    const jpeg = readFileSync(imageUrl)
    assert.equal(jpeg[0], 0xff)
    assert.equal(jpeg[1], 0xd8)
    assert.equal(jpeg[jpeg.length - 2], 0xff)
    assert.equal(jpeg[jpeg.length - 1], 0xd9)
  }
})

test('local sorting uses text country metadata', () => {
  const dutchStory = STORIES.find(story => story.countries.includes('Netherlands'))
  const europeanStory = STORIES.find(story => story.countries.includes('European Union'))
  assert.ok(dutchStory)
  assert.ok(europeanStory)
  assert.equal(isLocalStory(dutchStory, 'Netherlands'), true)
  assert.equal(isLocalStory(europeanStory, 'Netherlands'), true)
  assert.equal(isLocalStory(dutchStory, 'France'), false)
  assert.equal(isLocalStory(dutchStory, 'Worldwide'), false)
  assert.ok(STORIES.every(story => story.countries.length > 0))
})

test('quotes become sourced article cards with philosopher context', () => {
  assert.equal(QUOTES.length, 4)
  assert.equal(new Set(QUOTES.map(quote => quote.sourceUrl)).size, 4)
  for (const quote of QUOTES) {
    assert.ok(quote.sourceUrl.startsWith('https://'))
    assert.ok(quote.bio.length > 40)
    const story = quoteToStory(quote)
    assert.equal(story.id, -quote.id)
    assert.equal(story.headline, `“${quote.text}”`)
    assert.equal(story.body[0], quote.bio)
    assert.equal(story.sourceUrl, quote.sourceUrl)
    assert.deepEqual(story.countries, ['Worldwide'])
    assert.equal(story.imageUrl, undefined)
    assert.equal(getStoryLanguage(story), 'en')
  }
})

test('story pools validate data and filter languages without translating', () => {
  const dutch = makeStory({ id: 'nl', language: 'nl', sourceUrl: 'https://example.com/nl' })
  const english = makeStory({ id: 'en', language: 'en', category: 'science', sourceUrl: 'https://example.com/en' })
  const nature = makeStory({ id: 'nature', category: 'nature', sourceUrl: 'https://example.com/nature' })
  const people = makeStory({ id: 'people', category: 'people', sourceUrl: 'https://example.com/people' })
  const legacy = makeStory({ id: 'legacy', sourceUrl: 'https://example.com/legacy' })
  const pool = { version: 1, updatedAt: null, stories: [dutch, english, nature, people, legacy] }
  assert.deepEqual(parseStoryPool(pool), [dutch, english, nature, people, legacy])
  assert.equal(getStoryLanguage(legacy), 'en')
  assert.deepEqual(filterByLanguage(pool.stories, 'nl').map(story => story.id), ['nl'])
  assert.deepEqual(filterByLanguage(pool.stories, 'en').map(story => story.id), ['en', 'nature', 'people', 'legacy'])
  assert.throws(() => parseStoryPool({ version: 2, stories: [] }))
  assert.throws(() => parseStoryPool({ version: 1, stories: [makeStory({ sourceUrl: 'http://unsafe.example' })] }))
  assert.throws(() => parseStoryPool({ version: 1, stories: [{ ...makeStory(), language: 'de' }] }))
  assert.throws(() => parseStoryPool({ version: 1, stories: [{ ...makeStory(), category: 'other' }] }))
  assert.throws(() => parseStoryPool({ version: 1, stories: [makeStory(), makeStory()] }))
  assert.throws(() => parseStoryPool({
    version: 1,
    stories: [makeStory(), makeStory({ id: 'different-id' })],
  }))
  const fullPool = Array.from({ length: MAX_STORY_POOL_SIZE }, (_, index) => makeStory({
    id: `story-${index}`,
    sourceUrl: `https://example.com/story-${index}`,
  }))
  assert.equal(parseStoryPool({ version: 1, stories: fullPool }).length, MAX_STORY_POOL_SIZE)
  assert.throws(() => parseStoryPool({
    version: 1,
    stories: Array.from({ length: MAX_STORY_POOL_SIZE + 1 }, (_, index) => makeStory({
      id: `story-${index}`,
      sourceUrl: `https://example.com/story-${index}`,
    })),
  }))
  const actualPool = JSON.parse(readFileSync(new URL('../public/data/stories.json', import.meta.url), 'utf8'))
  const actualStories = parseStoryPool(actualPool)
  assert.ok(actualStories.length <= MAX_STORY_POOL_SIZE)
  assert.equal(new Set(actualStories.map(story => story.sourceUrl)).size, actualStories.length)
  const actualBatch = getStoryBatch(getStoryPoolWithFallback(actualStories, STORIES, 'en'), 0, STORIES_PER_REFRESH)
  assert.equal(actualBatch.length, STORIES_PER_REFRESH)
  assert.equal(new Set(actualBatch.map(story => story.id)).size, STORIES_PER_REFRESH)
})

test('science, nature and people categories have localized labels', () => {
  assert.equal(getCopy('en').science, 'Science')
  assert.equal(getCopy('en').nature, 'Nature')
  assert.equal(getCopy('en').people, 'People & society')
  assert.equal(getCopy('nl').science, 'Wetenschap')
  assert.equal(getCopy('nl').nature, 'Natuur')
  assert.equal(getCopy('nl').people, 'Mens & samenleving')
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.ok(app.includes('copy[story.category]'))
})

test('candidate workflow accepts empty and nonempty pools up to ten stories', () => {
  assert.deepEqual(parseStoryPool({ version: 1, stories: [] }), [])
  const stories = Array.from({ length: 10 }, (_, index) => makeStory({
    id: `candidate-${index}`,
    sourceUrl: `https://example.com/candidate-${index}`,
    category: 'science',
  }))
  const pool = { version: 1, updatedAt: '2026-12-26T07:00:00Z', stories }
  const parsed = parseStoryPool(pool)
  assert.equal(parsed.length, 10)
  assert.equal(new Set(parsed.map(story => story.sourceUrl)).size, 10)
})

test('a fresh story pool is validated and cached', async () => {
  const storage = createStorage()
  const story = makeStory({ language: 'en', category: 'science' })
  const fetcher = async () => new Response(JSON.stringify({ version: 1, stories: [story] }), { status: 200 })
  const result = await loadStoryPool(fetcher as typeof fetch, storage)
  assert.equal(result.fresh, true)
  assert.deepEqual(result.stories, [story])
  assert.ok(storage.values.has(STORY_POOL_STORAGE_KEY))
})

test('a failed refresh uses the last valid cached pool', async () => {
  const story = makeStory({ language: 'en' })
  const storage = createStorage({
    [STORY_POOL_STORAGE_KEY]: JSON.stringify({ version: 1, stories: [story] }),
  })
  const fetcher = async () => { throw new Error('offline') }
  const result = await loadStoryPool(fetcher as typeof fetch, storage)
  assert.equal(result.fresh, false)
  assert.deepEqual(result.stories, [story])
})

test('a failed refresh without cache returns an empty fallback', async () => {
  const storage = createStorage()
  const fetcher = async () => new Response('offline', { status: 503 })
  const result = await loadStoryPool(fetcher as typeof fetch, storage)
  assert.equal(result.fresh, false)
  assert.deepEqual(result.stories, [])
})

test('sharing uses the native share sheet when available', async () => {
  const target = { title: 'A story', url: 'https://example.com/story' }
  let received: typeof target | undefined
  const result = await shareStory(target, {
    share: async value => { received = value },
  })
  assert.equal(result, 'shared')
  assert.deepEqual(received, target)
})

test('sharing falls back to copying the source URL', async () => {
  let copied = ''
  const result = await shareStory(
    { title: 'A story', url: 'https://example.com/story' },
    { copyText: async text => { copied = text } },
  )
  assert.equal(result, 'copied')
  assert.equal(copied, 'https://example.com/story')
})

test('sharing handles unavailable, cancelled and failed requests', async () => {
  const target = { title: 'A story', url: 'https://example.com/story' }
  assert.equal(await shareStory(target, {}), 'unavailable')
  assert.equal(await shareStory(target, {
    share: async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }) },
  }), 'cancelled')
  assert.equal(await shareStory(target, {
    share: async () => { throw new Error('failed') },
  }), 'error')
})

test('read story IDs are deduplicated, recent and bounded', () => {
  assert.deepEqual(parseReadStoryIds(['a', 1, 'a', null, Number.NaN, ' ']), ['a', '1'])
  assert.deepEqual(parseReadStoryIds('invalid'), [])
  const ids = Array.from({ length: MAX_READ_STORIES }, (_, index) => `story-${index}`)
  const reopened = addReadStoryId(ids, 'story-0')
  assert.equal(reopened.length, MAX_READ_STORIES)
  assert.equal(reopened.at(-1), 'story-0')
  assert.equal(reopened[0], 'story-1')
  const added = addReadStoryId(ids, 'new-story')
  assert.equal(added.length, MAX_READ_STORIES)
  assert.equal(added.at(-1), 'new-story')
  assert.ok(!added.includes('story-0'))
})

test('share, read and text size controls are wired into the app', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const settings = readFileSync(new URL('../src/components/Settings.tsx', import.meta.url), 'utf8')
  assert.ok(app.includes('void handleShare(story)'))
  assert.ok(app.includes('copy.share'))
  assert.ok(app.includes('addReadStoryId(current, open)'))
  assert.ok(app.includes('readStoryIds.includes(String(story.id))'))
  assert.ok(app.includes("root.style.fontSize = fontScale === 'large' ? '112.5%' : '100%'"))
  assert.ok(settings.includes('selectedFontScale'))
  assert.ok(settings.includes('copy.textSize'))
  assert.ok(settings.includes('copy.standardText'))
  assert.ok(settings.includes('copy.largeText'))
  assert.ok(settings.includes('fontScale: selectedFontScale'))
})

test('settings removes the refresh timer and keeps accessible preferences', () => {
  const settings = readFileSync(new URL('../src/components/Settings.tsx', import.meta.url), 'utf8')
  const i18n = readFileSync(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.ok(settings.includes('env(safe-area-inset-top)'))
  assert.ok(settings.includes('min-h-11'))
  assert.ok(settings.includes('aria-pressed'))
  assert.ok(settings.includes('copy.fixedStoriesHint'))
  assert.ok(settings.includes('selectedFontScale'))
  assert.ok(!settings.includes('timer-words'))
  assert.ok(!settings.includes('durationMs'))
  assert.ok(!settings.includes('role="slider"'))
  assert.ok(!settings.includes('onPointerDown'))
  assert.ok(i18n.includes('Use Refresh for the next five stories.'))
  assert.ok(i18n.includes('Starts at zero when you open the app'))
  assert.ok(app.includes('STORIES_PER_REFRESH'))
  assert.ok(app.includes('loadStoryPool'))
  assert.ok(app.includes('copy.refresh'))
  assert.ok(app.includes('useReadingTimer()'))
  assert.ok(!app.includes('timerEndsAt'))
  assert.ok(!app.includes('ResetChoice'))
  assert.ok(!settings.includes('story-count-words'))
  assert.ok(!settings.includes('storyCount'))
  assert.ok(!settings.includes('MIN_STORY_COUNT'))
  assert.ok(!settings.includes('MAX_STORY_COUNT'))
  assert.ok(!app.includes('storyCount'))
  assert.ok(!settings.includes('Save and restart timer'))
  assert.ok(!settings.includes('Back without saving'))
  assert.ok(!settings.includes('custom-minutes'))
  assert.ok(!settings.includes('type="range"'))
})

test('the service worker uses network-first for story data', () => {
  const worker = readFileSync(new URL('../public/service-worker.js', import.meta.url), 'utf8')
  assert.ok(worker.includes("const CACHE = 'goodnews-v15'"))
  assert.ok(worker.includes("url.pathname.endsWith('/data/stories.json')"))
  const dataBlock = worker.split("url.pathname.endsWith('/data/stories.json')")[1].split('event.respondWith(')[1]
  assert.ok(dataBlock.includes('fetch(request)'))
  assert.ok(dataBlock.includes('caches.match(request)'))
})

test('source files contain no emojis or emoji-like interface symbols', () => {
  const sourceRoot = new URL('../src/', import.meta.url)
  const files = readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.(?:ts|tsx|css)$/.test(file))
  assert.ok(files.length > 0)
  for (const file of files) {
    const source = readFileSync(new URL(file, sourceRoot), 'utf8')
    assert.doesNotMatch(
      source,
      /[\p{Extended_Pictographic}\p{Regional_Indicator}\u2699\u2713\u2190]/u,
      `${file} contains an emoji or emoji-like interface symbol`,
    )
  }
})
