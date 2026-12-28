import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createReadingSession,
  formatElapsedTime,
  getReadingElapsedMs,
  parseReadingRecord,
  pauseReadingSession,
  resumeReadingSession,
} from '../src/lib/readingTimer.ts'

test('elapsed time counts up from zero and supports long sessions', () => {
  assert.equal(formatElapsedTime(0), '00:00:00')
  assert.equal(formatElapsedTime(999), '00:00:00')
  assert.equal(formatElapsedTime(1000), '00:00:01')
  assert.equal(formatElapsedTime(3_661_000), '01:01:01')
  assert.equal(formatElapsedTime(90_061_000), '25:01:01')
  assert.equal(formatElapsedTime(-1), '00:00:00')
  assert.equal(formatElapsedTime(Number.NaN), '00:00:00')
})

test('reading records accept only finite positive numbers', () => {
  assert.equal(parseReadingRecord(0), 0)
  assert.equal(parseReadingRecord(1000), 1000)
  assert.equal(parseReadingRecord(1000.9), 1000)
  assert.equal(parseReadingRecord(-1), 0)
  assert.equal(parseReadingRecord(Number.NaN), 0)
  assert.equal(parseReadingRecord(Number.POSITIVE_INFINITY), 0)
  assert.equal(parseReadingRecord('1000'), 0)
  assert.equal(parseReadingRecord(null), 0)
})

test('a reading session starts at zero and accumulates running time', () => {
  const session = createReadingSession(1000)
  assert.deepEqual(session, { elapsedMs: 0, runningSince: 1000 })
  assert.equal(getReadingElapsedMs(session, 1000), 0)
  assert.equal(getReadingElapsedMs(session, 61_000), 60_000)
  assert.equal(getReadingElapsedMs(session, 500), 0)
})

test('pausing excludes hidden time and resuming continues the same session', () => {
  const running = createReadingSession(1000)
  const paused = pauseReadingSession(running, 61_000)
  assert.deepEqual(paused, { elapsedMs: 60_000, runningSince: null })
  assert.equal(getReadingElapsedMs(paused, 121_000), 60_000)
  assert.equal(pauseReadingSession(paused, 999_999), paused)
  const resumed = resumeReadingSession(paused, 121_000)
  assert.equal(getReadingElapsedMs(resumed, 181_000), 120_000)
  assert.equal(resumeReadingSession(resumed, 999_999), resumed)
})

test('a session that starts hidden remains at zero until resumed', () => {
  const hidden = createReadingSession(1000, false)
  assert.equal(getReadingElapsedMs(hidden, 5000), 0)
  const resumed = resumeReadingSession(hidden, 5000)
  assert.equal(getReadingElapsedMs(resumed, 6000), 1000)
})

test('manual refresh and the reading timer are wired without the old reset timer', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const timer = readFileSync(new URL('../src/lib/readingTimer.ts', import.meta.url), 'utf8')
  assert.ok(app.includes('useReadingTimer()'))
  assert.ok(app.includes('copy.refresh'))
  assert.ok(app.includes('void chooseStories()'))
  assert.ok(app.includes('copy.readQuote'))
  assert.ok(app.includes('formatElapsedTime(readingElapsedMs)'))
  assert.ok(app.includes('formatElapsedTime(readingRecordMs)'))
  assert.ok(app.includes('role="timer"'))
  assert.ok(app.includes('setBatchStart(value => getNextStartIndex'))
  assert.ok(app.includes('setFeedQuoteIndex(null)'))
  assert.ok(!app.includes('verhalen.unshift'))
  assert.ok(!app.includes('timerEndsAt'))
  assert.ok(!app.includes('durationMs'))
  assert.ok(!app.includes('ResetChoice'))
  assert.ok(timer.includes("addEventListener('visibilitychange'"))
  assert.ok(timer.includes("addEventListener('pagehide'"))
  assert.ok(timer.includes("addEventListener('pageshow'"))
  assert.ok(timer.includes('READING_RECORD_STORAGE_KEY'))
  assert.ok(timer.includes('localStorage.setItem'))
  assert.ok(timer.includes('30_000'))
})
