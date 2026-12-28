import { DateTime } from 'luxon'

const ZONE = 'Europe/Rome'
const FORMAT = "EEE, dd LLL yyyy HH:mm:ss 'GMT'ZZZ"

/**
 * ViaggiaTreno expects a local wall-clock timestamp with the actual Rome UTC offset.
 * Explicit queries must have both parameters; keep live and dated cache keys separate.
 */
export function stationBoardQuery(
  requestUrl: string,
  stationId: string,
  requestedDate: unknown,
  requestedTime: unknown,
  now: DateTime = DateTime.now()
) {
  const type = requestUrl.split('?')[0].split('/').pop()
  if (type !== 'arrival' && type !== 'departure') return null

  const hasDate = requestedDate !== undefined && requestedDate !== null
  const hasTime = requestedTime !== undefined && requestedTime !== null
  const explicit = hasDate || hasTime
  let date = now.setZone(ZONE).set({ second: 0, millisecond: 0 })

  if (explicit) {
    if (typeof requestedDate !== 'string' || typeof requestedTime !== 'string') return null
    const input = `${requestedDate.trim()} ${requestedTime.trim()}`
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(input)) return null
    date = DateTime.fromFormat(input, 'yyyy-MM-dd HH:mm', { zone: ZONE, locale: 'en' })
    // Luxon normalizes non-existent wall-clock times during the spring DST transition.
    if (!date.isValid || date.toFormat('yyyy-MM-dd HH:mm') !== input) return null
  }

  const direction = type === 'departure' ? 'partenze' : 'arrivi'
  const dateSegment = date.setLocale('en').toFormat(FORMAT)
  const baseKey = `${direction}/${stationId}`

  return {
    direction,
    dateSegment,
    cacheKey: explicit ? `${baseKey}/${dateSegment}` : baseKey,
  }
}
