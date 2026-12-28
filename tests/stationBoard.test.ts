import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { DateTime } from 'luxon'
import { stationBoardQuery } from '../utils/stationBoard'

const winter = DateTime.fromISO('2026-12-28T15:05:46Z', { setZone: true })

test('live departures use Rome winter time and a stable cache key', () => {
  const board = stationBoardQuery(
    '/stations/S05701/departure',
    'S05701',
    undefined,
    undefined,
    winter
  )
  assert.deepEqual(board, {
    direction: 'partenze',
    dateSegment: 'Mon, 28 Dec 2026 16:05:00 GMT+0100',
    cacheKey: 'partenze/S05701',
  })
})

test('explicit station query preserves direction, summer offset and time', () => {
  const first = stationBoardQuery(
    '/stations/S05701/departure?date=2026-05-14&time=16:00',
    'S05701',
    '2026-05-14',
    '16:00'
  )!
  const second = stationBoardQuery(
    '/stations/S05701/departure?date=2026-05-14&time=18:00',
    'S05701',
    '2026-05-14',
    '18:00'
  )!
  const tomorrow = stationBoardQuery('/stations/S05701/departure', 'S05701', '2026-05-15', '16:00')!
  assert.equal(first.dateSegment, 'Thu, 14 May 2026 16:00:00 GMT+0200')
  assert.equal(second.dateSegment, 'Thu, 14 May 2026 18:00:00 GMT+0200')
  assert.notEqual(first.cacheKey, second.cacheKey)
  assert.notEqual(first.cacheKey, tomorrow.cacheKey)
  assert.notEqual(first.cacheKey, 'partenze/S05701')
})

test('LeFrecce arrivals use the resolved ViaggiaTreno station id', () => {
  const board = stationBoardQuery(
    '/lefrecce/stations/12345/arrival?date=2026-12-29&time=08:30',
    'S05701',
    '2026-12-29',
    '08:30'
  )!
  assert.equal(board.direction, 'arrivi')
  assert.equal(board.dateSegment, 'Tue, 29 Dec 2026 08:30:00 GMT+0100')
  assert.match(board.cacheKey, /^arrivi\/S05701\//)
})

test('invalid, incomplete and nonexistent local dates are rejected', () => {
  const path = '/stations/S05701/departure'
  assert.equal(stationBoardQuery(path, 'S05701', '2026-02-30', '12:00'), null)
  assert.equal(stationBoardQuery(path, 'S05701', '2026-05-14', undefined), null)
  assert.equal(stationBoardQuery(path, 'S05701', undefined, '12:00'), null)
  assert.equal(stationBoardQuery(path, 'S05701', '2026-05-14', '25:00'), null)
  assert.equal(stationBoardQuery(path, 'S05701', '2027-03-28', '02:30'), null)
})
