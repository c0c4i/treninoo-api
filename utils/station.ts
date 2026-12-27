import { Station } from '../model/Station'
import Database from '@ioc:Adonis/Lucid/Database'

export { findStationByName, toLeFrecceStationCode }

// Return Station object or undefined if not found
async function findStationByName(stationName: string): Promise<Station | undefined> {
  const result = await Database.from('stations')
    .select('viaggiotreno_station_code')
    .whereRaw('LOWER(lefrecce_name) = ?', [stationName.toLowerCase()])

  if (result.length === 0) return undefined

  return new Station(result[0].viaggiotreno_station_code, stationName)
}

// The app can send ViaggiaTreno codes (S06421) from saved stations, while solutions
// need the numeric LeFrecce id (830006421). Unknown codes are returned unchanged.
async function toLeFrecceStationCode(code: string): Promise<string> {
  if (/^\d+$/.test(code)) return code

  const station = await Database.from('stations')
    .select('lefrecce_station_code')
    .where('viaggiotreno_station_code', code)
    .first()

  // Same numbering rule statusLeFrecce uses in the other direction
  return station?.lefrecce_station_code ?? code.replace(/^S(\d{5})$/, '8300$1')
}
