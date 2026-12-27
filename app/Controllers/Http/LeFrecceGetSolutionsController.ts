import GetSolutionValidator from 'App/Validators/GetSolutionValidator'
import axios from 'axios'
import Logger from '@ioc:Adonis/Core/Logger'
import { Solution } from '../../../model/Solution'
import { Station } from '../../../model/Station'
import { findStationByName, toLeFrecceStationCode } from '../../../utils/station'
import LeFrecceService from 'App/Services/LeFrecceService'
import TrenitaliaAdapterService from 'App/Services/TrenitaliaAdapterService'

export default class LeFrecceGetSolutionsController {
  private leFrecceService = new LeFrecceService()
  private adapterService = new TrenitaliaAdapterService()

  public async index({ request, response }) {
    const payload = await request.validate(GetSolutionValidator)

    const url = `https://www.lefrecce.it/Channels.Website.BFF.WEB/website/ticket/solutions`

    try {
      payload.departureStation = await toLeFrecceStationCode(payload.departureStation)
      payload.arrivalStation = await toLeFrecceStationCode(payload.arrivalStation)

      if (this.adapterService.isEnabled()) {
        // Trenitalia's gateway can fail (outage, IP no longer whitelisted).
        // Station ids are PICO LocationIds on both paths, so LeFrecce scraping
        // can serve the same request instead of returning a 500.
        try {
          const data = await this.adapterService.getSolutions({
            departureStation: payload.departureStation,
            arrivalStation: payload.arrivalStation,
            date: payload.date.toString().slice(0, -6),
            onlyFrecce: payload.onlyFrecce,
            onlyRegional: payload.onlyRegional,
            onlyIntercity: payload.onlyIntercity,
            noChanges: payload.noChanges,
            offset: payload.offset,
            limit: 10, // match the LeFrecce path's page size (adapter defaults to 5)
          })
          const solutions = data.solutions.map((dto) => Solution.fromAdapter(dto))
          return response.send({
            total: solutions.length,
            solutions,
          })
        } catch (error) {
          // Never log error.message: it can contain the adapter's address.
          // `reason` is the adapter's own validation message, sent only on 4xx.
          Logger.warn(
            {
              status: error?.response?.status,
              code: error?.code,
              reason: error?.response?.data?.message,
              search: payload,
            },
            'adapter solutions failed, falling back to LeFrecce'
          )
        }
      }

      const { token, cookie } = await this.leFrecceService.getToken()

      const { data: data } = await axios.post(
        url,
        {
          departureLocationId: payload.departureStation,
          arrivalLocationId: payload.arrivalStation,
          departureTime: payload.date.toString().slice(0, -6),
          adults: 1,
          children: 0,
          criteria: {
            frecceOnly: payload.onlyFrecce ?? false,
            regionalOnly: payload.onlyRegional ?? false,
            intercityOnly: payload.onlyIntercity ?? false,
            noChanges: payload.noChanges ?? false,
            order: 'DEPARTURE_DATE',
            offset: payload.offset ?? 0,
            limit: 10,
          },
          advancedSearchRequest: {
            bestFare: false,
            bikeFilter: false,
          },
        },
        {
          headers: {
            'x-csrf-token': token,
            cookie,
          },
        }
      )

      const solutions: Solution[] = []

      const stationsMap = new Map<string, Station>()
      for (const solution of data.solutions) {
        for (const node of solution.solution.nodes) {
          if (!stationsMap.has(node.origin)) {
            const origin = await findStationByName(node.origin)
            if (origin) stationsMap.set(node.origin, origin!)
          }

          if (!stationsMap.has(node.destination)) {
            const destination = await findStationByName(node.destination)
            if (destination) stationsMap.set(node.destination, destination!)
          }

          node.originStation = stationsMap.get(node.origin)
          node.destinationStation = stationsMap.get(node.destination)
        }

        solutions.push(Solution.fromLeFrecce(solution))
      }

      response.send({
        total: solutions.length,
        solutions,
      })
    } catch (error) {
      if (error?.response?.status === 400) {
        return response.send({
          total: 0,
          solutions: [],
        })
      }

      // Stack only: the raw axios error also carries the CSRF token and cookie
      Logger.error(
        {
          status: error?.response?.status,
          code: error?.code,
          err: error?.stack,
          search: payload,
        },
        'lefrecce solutions failed'
      )

      response.status(500).send({
        message: 'Internal server error',
      })
    }
  }
}
