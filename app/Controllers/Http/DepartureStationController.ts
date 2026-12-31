import Env from '@ioc:Adonis/Core/Env'
import { vtGet, VT_TTL } from 'App/Services/ViaggiaTrenoClient'
import { Station } from '../../../model/Station'
import { checkItaloTrainCode } from '../../../utils/italo'

export default class DepartureStationController {
  public async find({ request, response }) {
    const id = request.param('id')
    const url = Env.get('BASE_URL') + `/cercaNumeroTrenoTrenoAutocomplete/${id}`

    const data = await vtGet(url, VT_TTL.trainSearch)

    const lines = data.split('\n')
    lines.splice(lines.length - 1, 1)

    const stations: Station[] = []
    lines.forEach((line) => {
      stations.push(Station.fromDeparture(line))
    })

    // Italo numbers are 81xx, 89xx and 99xx. Also ask when Trenitalia doesn't know the train,
    // so new Italo ranges keep working. Asking for every search meant ~69k useless calls a day.
    const mayBeItalo = /^(81|89|99)\d{2}$/.test(id) || stations.length === 0
    const is_italo = mayBeItalo && (await checkItaloTrainCode(id))

    response.send({
      url: url,
      total: stations.length,
      is_italo,
      stations: stations,
    })
  }
}
