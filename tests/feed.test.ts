import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { QUOTES } from '../src/data/quotes.ts'
import { STORIES } from '../src/data/stories.ts'
import {
  clampDuration,
  clampStoryCount,
  formatDurationLabel,
  formatRemainingTime,
  getNextStartIndex,
  getSlidingValue,
  getStoryBatch,
  isLocalStory,
  quoteToStory,
} from '../src/lib/feed.ts'

test('story count is limited to 1–15', () => {
  assert.equal(clampStoryCount(0), 1)
  assert.equal(clampStoryCount(1), 1)
  assert.equal(clampStoryCount(15), 15)
  assert.equal(clampStoryCount(16), 15)
  assert.equal(clampStoryCount(3.6), 4)
  assert.equal(clampStoryCount(Number.NaN), 1)
})

test('story batches wrap through the library', () => {
  const items = Array.from({ length: 20 }, (_, index) => index + 1)
  const batch = getStoryBatch(items, 18, 15)
  assert.equal(batch.length, 15)
  assert.deepEqual(batch.slice(0, 4), [19, 20, 1, 2])
  assert.equal(getNextStartIndex(0, 15, 20), 15)
  assert.equal(getNextStartIndex(15, 15, 20), 10)
  assert.deepEqual(getStoryBatch([], 0, 5), [])
})

test('dragging words changes values in the correct direction and respects bounds', () => {
  assert.equal(getSlidingValue(5, -48, 1, 15), 6)
  assert.equal(getSlidingValue(5, 48, 1, 15), 4)
  assert.equal(getSlidingValue(5, -47, 1, 15), 5)
  assert.equal(getSlidingValue(1, 48, 1, 15), 1)
  assert.equal(getSlidingValue(15, -48, 1, 15), 15)
})

test('timer and duration formatting', () => {
  assert.equal(clampDuration(0), 60_000)
  assert.equal(clampDuration(999_999_999_999), 604_800_000)
  assert.equal(formatRemainingTime(0), '00:00:00')
  assert.equal(formatRemainingTime(3_661_000), '01:01:01')
  assert.equal(formatDurationLabel(60_000), '1 min')
  assert.equal(formatDurationLabel(3_600_000), '1 hour')
  assert.equal(formatDurationLabel(5_400_000), '1.5 hours')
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
  }
})

test('settings provides draggable words for both timer and story count', () => {
  const settings = readFileSync(new URL('../src/components/Settings.tsx', import.meta.url), 'utf8')
  assert.ok(settings.includes('id="timer-words"'))
  assert.ok(settings.includes('id="story-count-words"'))
  assert.ok(settings.includes('role="slider"'))
  assert.ok(settings.includes('onPointerDown'))
  assert.ok(settings.includes('onPointerMove'))
  assert.ok(settings.includes('onKeyDown'))
  assert.ok(settings.includes('aria-orientation="vertical"'))
  assert.ok(settings.includes('max={12}'))
  assert.ok(settings.includes('rangeLabel="1–12 hours"'))
  assert.ok(settings.includes('transform 450ms ease-out'))
  assert.ok(settings.includes('Confirm'))
  assert.ok(settings.includes('Selected'))
  assert.ok(settings.includes('aria-label="Confirm settings"'))
  assert.ok(settings.includes('env(safe-area-inset-top)'))
  assert.ok(settings.includes('Swipe the words up or down.'))
  assert.ok(!settings.includes('id="story-count"'))
  assert.ok(!settings.includes('Save and restart timer'))
  assert.ok(!settings.includes('Back without saving'))
  assert.ok(!settings.includes('formatDurationLabel'))
  assert.ok(!settings.includes('custom-minutes'))
  assert.ok(!settings.includes('type="range"'))
  assert.ok(!settings.includes('TIMER_PRESETS'))
  assert.ok(!settings.includes('STORY_PRESETS'))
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
