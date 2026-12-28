import { useEffect, useState } from 'react'

export const READING_RECORD_STORAGE_KEY = 'good-news-reading-record-v1'

export interface ReadingSession {
  elapsedMs: number
  runningSince: number | null
}

function normalizeTimestamp(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback
}

export function createReadingSession(now: number, running = true): ReadingSession {
  return { elapsedMs: 0, runningSince: running ? normalizeTimestamp(now) : null }
}

export function getReadingElapsedMs(session: ReadingSession, now: number): number {
  const accumulated = Number.isFinite(session.elapsedMs) ? Math.max(0, session.elapsedMs) : 0
  if (session.runningSince === null || !Number.isFinite(session.runningSince)) return accumulated
  const current = normalizeTimestamp(now, session.runningSince)
  return accumulated + Math.max(0, current - session.runningSince)
}

export function pauseReadingSession(session: ReadingSession, now: number): ReadingSession {
  if (session.runningSince === null) return session
  return { elapsedMs: getReadingElapsedMs(session, now), runningSince: null }
}

export function resumeReadingSession(session: ReadingSession, now: number): ReadingSession {
  if (session.runningSince !== null) return session
  return { ...session, runningSince: normalizeTimestamp(now) }
}

export function parseReadingRecord(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

export function formatElapsedTime(milliseconds: number): string {
  const safeMilliseconds = Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0
  const totalSeconds = Math.floor(safeMilliseconds / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':')
}

function loadReadingRecord(): number {
  try {
    return parseReadingRecord(JSON.parse(localStorage.getItem(READING_RECORD_STORAGE_KEY) ?? 'null'))
  } catch {
    return 0
  }
}

export function useReadingTimer() {
  const [elapsedMs, setElapsedMs] = useState(0)
  const [recordMs, setRecordMs] = useState(loadReadingRecord)

  useEffect(() => {
    let session = createReadingSession(Date.now(), !document.hidden)
    let record = loadReadingRecord()
    let persistedRecord = record
    let lastWrite = Date.now()

    const saveRecord = (elapsed: number, force = false) => {
      const now = Date.now()
      if (elapsed > record) {
        record = elapsed
        setRecordMs(record)
      }
      if (record > persistedRecord && (force || now - lastWrite >= 30_000)) {
        try {
          localStorage.setItem(READING_RECORD_STORAGE_KEY, JSON.stringify(record))
          persistedRecord = record
          lastWrite = now
        } catch {}
      }
    }

    const tick = () => {
      const elapsed = getReadingElapsedMs(session, Date.now())
      setElapsedMs(elapsed)
      saveRecord(elapsed)
    }

    const pause = () => {
      session = pauseReadingSession(session, Date.now())
      const elapsed = getReadingElapsedMs(session, Date.now())
      setElapsedMs(elapsed)
      saveRecord(elapsed, true)
    }

    const resume = () => {
      session = resumeReadingSession(session, Date.now())
      setElapsedMs(getReadingElapsedMs(session, Date.now()))
    }

    const onVisibilityChange = () => {
      if (document.hidden) pause()
      else resume()
    }

    const interval = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', pause)
    window.addEventListener('pageshow', resume)
    tick()

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', pause)
      window.removeEventListener('pageshow', resume)
      pause()
    }
  }, [])

  return { elapsedMs, recordMs: Math.max(recordMs, elapsedMs) }
}
