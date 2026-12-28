import type { Quote, Story } from '../types'

export const STORIES_PER_REFRESH = 5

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
