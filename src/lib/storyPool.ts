import type { Language, Story } from '../types'

export const STORY_POOL_STORAGE_KEY = 'good-news-story-pool-v1'
export const MAX_STORY_POOL_SIZE = 500

export interface StoryPoolStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export interface StoryPoolResult {
  stories: Story[]
  fresh: boolean
}

export function isLanguage(value: unknown): value is Language {
  return value === 'nl' || value === 'en'
}

export function getStoryLanguage(story: Story): Language {
  return story.language ?? 'en'
}

export function filterByLanguage(stories: readonly Story[], language: Language): Story[] {
  return stories.filter(story => getStoryLanguage(story) === language)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

function isImageCredit(value: unknown): boolean {
  if (value === undefined) return true
  if (!isRecord(value)) return false
  return isNonEmptyString(value.author)
    && isNonEmptyString(value.sourceUrl)
    && isNonEmptyString(value.license)
    && isNonEmptyString(value.licenseUrl)
}

function isChart(value: unknown): boolean {
  if (value === undefined) return true
  if (!isRecord(value) || !isNonEmptyString(value.note) || !Array.isArray(value.data)) return false
  return value.data.every(item => isRecord(item)
    && isNonEmptyString(item.name)
    && typeof item.value === 'number'
    && Number.isFinite(item.value))
}

function isStory(value: unknown): value is Story {
  if (!isRecord(value)) return false
  const validId = (typeof value.id === 'number' && Number.isFinite(value.id)) || isNonEmptyString(value.id)
  return validId
    && isNonEmptyString(value.headline)
    && isNonEmptyString(value.date)
    && isNonEmptyString(value.source)
    && isNonEmptyString(value.sourceUrl)
    && value.sourceUrl.startsWith('https://')
    && isStringArray(value.body)
    && isStringArray(value.countries)
    && isNonEmptyString(value.photoColor)
    && isOptionalString(value.imageUrl)
    && isOptionalString(value.imageAlt)
    && isImageCredit(value.imageCredit)
    && isChart(value.chart)
    && (value.language === undefined || isLanguage(value.language))
    && (value.category === undefined || value.category === 'science' || value.category === 'nature' || value.category === 'people')
}

export function parseStoryPool(value: unknown): Story[] {
  if (
    !isRecord(value)
    || value.version !== 1
    || !Array.isArray(value.stories)
    || value.stories.length > MAX_STORY_POOL_SIZE
    || !value.stories.every(isStory)
  ) {
    throw new Error('Invalid story pool')
  }
  const ids = new Set<Story['id']>()
  const urls = new Set<string>()
  for (const story of value.stories) {
    if (ids.has(story.id) || urls.has(story.sourceUrl)) throw new Error('Invalid story pool')
    ids.add(story.id)
    urls.add(story.sourceUrl)
  }
  return [...value.stories]
}

export async function loadStoryPool(fetcher: typeof fetch, storage: StoryPoolStorage): Promise<StoryPoolResult> {
  try {
    const response = await fetcher('./data/stories.json', { cache: 'no-store' })
    if (!response.ok) throw new Error(`Story pool request failed: ${response.status}`)
    const stories = parseStoryPool(await response.json())
    try {
      storage.setItem(STORY_POOL_STORAGE_KEY, JSON.stringify({ version: 1, stories }))
    } catch {}
    return { stories, fresh: true }
  } catch {
    try {
      const cached = storage.getItem(STORY_POOL_STORAGE_KEY)
      if (cached) return { stories: parseStoryPool(JSON.parse(cached)), fresh: false }
    } catch {}
    return { stories: [], fresh: false }
  }
}
