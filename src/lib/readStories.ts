import type { Story } from '../types'

export const READ_STORIES_STORAGE_KEY = 'good-news-read-stories-v1'
export const MAX_READ_STORIES = 500

export function parseReadStoryIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const ids = value
    .filter(item => (typeof item === 'string' && item.trim().length > 0)
      || (typeof item === 'number' && Number.isFinite(item)))
    .map(String)
  return [...new Set(ids)].slice(-MAX_READ_STORIES)
}

export function addReadStoryId(ids: readonly string[], id: Story['id']): string[] {
  const normalized = String(id)
  return [...ids.filter(existing => existing !== normalized), normalized].slice(-MAX_READ_STORIES)
}
