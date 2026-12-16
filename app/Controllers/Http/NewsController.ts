import axios from 'axios'
import { vtGet, VT_TTL, ViaggiaTrenoUnavailableException } from 'App/Services/ViaggiaTrenoClient'
import * as cheerio from 'cheerio'
import { Strike } from '../../../model/Strike'
import { parseStringPromise } from 'xml2js'

export default class NewsController {
  public async index({ response }) {
    try {
      // Fetch "Notizie Infomobilità" news from the official website
      const newsInfomobilita = await this.fetchNews(
        'http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno/infomobilitaRSS/false'
      )

      // Fetch "Modifiche Programmate" news from the official website
      const newsModificheProgrammate = await this.fetchNews(
        'http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno/infomobilitaRSS/true'
      )

      // Fetch strikes from the official RSS feed
      let strikes: Strike[] = []
      try {
        strikes = await this.fetchStrikes()
      } catch (error) {
        console.error('Error fetching strikes:', error)
      }

      return response.json({ newsInfomobilita, newsModificheProgrammate, strikes })
    } catch (error) {
      if (error instanceof ViaggiaTrenoUnavailableException) throw error
      console.error('Error fetching or parsing data:', error)
      return response.status(500).json({ message: 'Failed to fetch news' })
    }
  }

  private async fetchNews(url: string) {
    const html = await vtGet(url, VT_TTL.news)
    const $ = cheerio.load(html)
    const newsContainer = $('#accordionGenericInfomob')
    const newsItems: { title: string; date: string | null; content: string }[] = []

    newsContainer.find('li').each((_, element) => {
      const title = $(element).find('a').first().text().trim()
      const dateText = $(element).find('div > div > div > h4').text().trim()
      let date = dateText ? dateText : null
      const content = $(element).find('div > div > div > div').html()?.trim() || ''

      if (date) {
        const dateParts = date.split('.')
        const formattedDate = new Date(
          parseInt(dateParts[2], 10),
          parseInt(dateParts[1], 10) - 1,
          parseInt(dateParts[0], 10)
        ).toISOString()
        date = formattedDate
      }

      if (title && content) {
        newsItems.push({ title, date, content })
      }
    })

    return newsItems
  }

  private async fetchStrikes(): Promise<Strike[]> {
    const response = await axios.get('https://scioperi.mit.gov.it/feed')
    const xml = response.data

    const parsed = await parseStringPromise(xml, {
      trim: true,
      explicitArray: false,
      mergeAttrs: true,
    })

    const items = parsed.rss.channel.item
    const strikes: Strike[] = []

    for (const item of Array.isArray(items) ? items : [items]) {
      const title = item.title
      const description = item.description
      const pubDate = new Date(item.pubDate).toISOString().slice(0, 10)

      const data = {
        pub_date: pubDate,
      }

      // Extract from title
      title.split(' - ').forEach((part) => {
        const [key, ...rest] = part.split(':')
        const value = rest.join(':').trim()
        if (key && value) {
          const k = key.toLowerCase().replace(/\s+/g, '_')
          data[k] = value
        }
      })

      // Extract from description ("Key: value" per line)
      for (const part of description.split(/\r?\n|<br\s*\/?>/i)) {
        const [key, ...rest] = part.split(':')
        const value = rest.join(':').trim()
        if (key.trim() && value) {
          const k = key.trim().toLowerCase().replace(/\s+/g, '_')
          data[k] = value
        }
      }

      if (!this.isRailStrike(data)) continue

      const strike = Strike.fromFeed(data)

      strikes.push(strike)
    }

    return strikes
  }

  // Ferroviario/Generale always stop trains; Plurisettoriale and TPL (e.g. FS Sud Est)
  // only when railway staff are involved. "Appalti ferroviari" (cleaning, catering) is skipped.
  private isRailStrike(data: Record<string, string>): boolean {
    const sector = data['settore']
    if (sector === 'Ferroviario' || sector === 'Generale') return true
    if (sector !== 'Plurisettoriale' && sector !== 'Trasporto pubblico locale') return false
    return /ferroviari/i.test(`${data['modalità'] ?? ''} ${data['categoria'] ?? ''}`)
  }
}
