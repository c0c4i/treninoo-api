import { vtGet, VT_TTL } from 'App/Services/ViaggiaTrenoClient'
import { StationTrain } from '../../../model/StationTrain'
import Env from '@ioc:Adonis/Core/Env'
import Database from '@ioc:Adonis/Lucid/Database'
import { stationBoardQuery } from '../../../utils/stationBoard'

export default class ViaggioTrenoStationController {
  public async status({ request, response, lefrecceStationCode }) {
    const id = lefrecceStationCode ?? request.param('id')
    const board = stationBoardQuery(request.url(), id, request.input('date'), request.input('time'))
    if (!board) {
      return response.status(400).send({ error: 'Use date=YYYY-MM-DD and time=HH:mm together' })
    }

    const url = encodeURI(Env.get('BASE_URL') + `/${board.direction}/${id}/${board.dateSegment}`)
    const data = await vtGet(url, VT_TTL.realtime, board.cacheKey)

    if (!Array.isArray(data)) return response.status(404).send({ error: 'Not found' })

    const trains: StationTrain[] = []

    for (const train of data) {
      trains.push(StationTrain.fromJson(train))
    }

    response.send({
      url: url,
      total: trains.length,
      trains,
    })
  }

  public async dump() {
    return await Database.from('stations').select('*')
  }

  public async statusLeFrecce({ request, response }) {
    const id = request.param('id')

    // Get viaggiotreno station code from database
    const station = await Database.from('stations')
      .select('viaggiotreno_station_code')
      .where('lefrecce_station_code', id)
      .first()

    const stationCode = station?.viaggiotreno_station_code ?? `S${id.toString().slice(-5)}`
    return this.status({ request, response, lefrecceStationCode: stationCode })
  }
}
