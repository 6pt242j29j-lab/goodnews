import type { Quote, Story } from '../types'

export const STORIES_PER_REFRESH = 5
export const MIN_DURATION_MS = 60_000
export const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000

export function clampDuration(value: number): number {
  if (!Number.isFinite(value)) return MIN_DURATION_MS
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(value)))
}

function normalizeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0
}

export function getStoryScrollOptions(reducedMotion: boolean): ScrollIntoViewOptions {
  return { behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }
}

export function getStoryBatch<T>(items: readonly T[], startIndex: number, count: number): T[] {
  if (items.length === 0) return []
  const normalizedStart = Number.isFinite(startIndex) ? Math.trunc(startIndex) : 0
  const wrappedStart = ((normalizedStart % items.length) + items.length) % items.length
  const batchSize = Math.min(normalizeCount(count), items.length)
  return Array.from({ length: batchSize }, (_, offset) => items[(wrappedStart + offset) % items.length])
}

export function getNextStartIndex(startIndex: number, count: number, total: number): number {
  if (total <= 0) return 0
  const normalizedStart = Number.isFinite(startIndex) ? Math.trunc(startIndex) : 0
  return (normalizedStart + normalizeCount(count)) % total
}

export function getSlidingValue(startValue: number, deltaY: number, min: number, max: number): number {
  const normalizedStart = Number.isFinite(startValue) ? Math.round(startValue) : min
  const steps = Math.trunc(-deltaY / 48)
  return Math.min(max, Math.max(min, normalizedStart + steps))
}

export function formatRemainingTime(milliseconds: number): string {
  const remaining = Math.max(0, milliseconds)
  const hours = Math.floor(remaining / 3_600_000)
  const minutes = Math.floor((remaining % 3_600_000) / 60_000)
  const seconds = Math.floor((remaining % 60_000) / 1000)
  return [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':')
}

export function formatDurationLabel(milliseconds: number): string {
  const totalMinutes = Math.round(milliseconds / 60_000)
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = totalMinutes / 60
  if (Number.isInteger(hours)) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
  return `${hours.toFixed(1)} hours`
}

export function isLocalStory(story: Story, land: string): boolean {
  return land !== 'Worldwide' && story.countries.some(country => country === land || country === 'European Union')
}

export function quoteToStory(quote: Quote): Story {
  return {
    id: -quote.id,
    headline: `“${quote.text}”`,
    date: `${quote.author} · ${quote.lifespan}`,
    source: quote.work,
    sourceUrl: quote.sourceUrl,
    body: [quote.bio, quote.context],
    countries: ['Worldwide'],
    photoColor: '#DDE8D5',
  }
}
