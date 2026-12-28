import { setTimeout as sleep } from 'node:timers/promises'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import { DateTime } from 'luxon'
import env from '#start/env'

const DEFAULT_URL = 'https://nominatim.openstreetmap.org/search'
const RETRY_NOT_FOUND_AFTER_DAYS = 30
const BLOCK_AFTER_FAILURE_MS = 5 * 60_000
const BRAZIL = { minLat: -34, maxLat: 6, minLon: -74.5, maxLon: -34 }

/**
 * Só áreas servem de posição para um bairro. O Nominatim também devolve ruas (`residential`),
 * estações (`railway`), lazer etc. com o mesmo nome; esses pontos seriam falsos no mapa.
 */
const AREA_TYPES = new Set([
  'suburb',
  'neighbourhood',
  'quarter',
  'city_district',
  'borough',
  'hamlet',
  'village',
  'town',
  'city',
  'municipality',
  'locality',
])

interface Place {
  uf: string
  city_key: string
  neighborhood_key: string
  city: string
  neighborhood: string
}

interface Options {
  enabled?: boolean
  url?: string
  contact?: string
  fetcher?: typeof fetch
  delayMs?: number
}

type Lookup =
  | { status: 'found'; latitude: number; longitude: number }
  | { status: 'not_found' }
  | { status: 'stop' }

function toDateTime(value: unknown) {
  if (value instanceof Date) return DateTime.fromJSDate(value)
  const text = String(value)
  const parsed = DateTime.fromSQL(text, { zone: 'utc' })
  return parsed.isValid ? parsed : DateTime.fromISO(text)
}

/**
 * Posição aproximada de bairros para o mapa do painel.
 *
 * Só "bairro, cidade, UF, Brasil" sai do servidor: nenhum nome, matrícula, rua ou número, e nada
 * que ligue o texto a um estudante. O resultado fica em `geocoded_places`, então cada bairro é
 * consultado uma única vez. Desligado por padrão (`GEOCODING_ENABLED`).
 */
export default class Geocoder {
  static options: Options = {}
  static #running = false
  static #current: Promise<unknown> | null = null
  static #blockedUntil = 0

  static configure(options: Options) {
    Geocoder.options = options
    Geocoder.#blockedUntil = 0
  }

  static enabled() {
    return Geocoder.options.enabled ?? env.get('GEOCODING_ENABLED', false)
  }

  /** Bairro sem posição ainda, ou que não foi encontrado há tempo suficiente para tentar de novo. */
  static needsLookup(status: string | null, attemptedAt: unknown) {
    if (!status) return true
    if (status !== 'not_found') return false
    return toDateTime(attemptedAt) < DateTime.utc().minus({ days: RETRY_NOT_FOUND_AFTER_DAYS })
  }

  /** Dispara a busca em segundo plano; só uma roda por vez e falhas dão um intervalo. */
  static kick() {
    if (!Geocoder.enabled() || Geocoder.#running || Date.now() < Geocoder.#blockedUntil) return
    Geocoder.#running = true
    Geocoder.#current = Geocoder.run()
      .catch((error) => {
        Geocoder.#blockedUntil = Date.now() + BLOCK_AFTER_FAILURE_MS
        logger.error({ err: error }, 'Falha ao localizar bairros para o mapa.')
      })
      .finally(() => {
        Geocoder.#running = false
      })
  }

  /** Aguarda a busca em segundo plano terminar (usado nos testes e no encerramento). */
  static async settled() {
    await Geocoder.#current
  }

  static async run() {
    const delayMs = Geocoder.options.delayMs ?? 1100
    let resolved = 0
    for (;;) {
      const batch = await Geocoder.pending(20)
      if (!batch.length) return { resolved, stopped: false }
      for (const place of batch) {
        const result = await Geocoder.lookup(place)
        if (result.status === 'stop') {
          Geocoder.#blockedUntil = Date.now() + BLOCK_AFTER_FAILURE_MS
          return { resolved, stopped: true }
        }
        await Geocoder.save(place, result)
        resolved++
        if (delayMs > 0) await sleep(delayMs)
      }
    }
  }

  static async pending(limit: number): Promise<Place[]> {
    const staleBefore = DateTime.utc().minus({ days: RETRY_NOT_FOUND_AFTER_DAYS }).toSQL()
    const rows = await db
      .from('student_locations as l')
      .join('students as s', 's.id', 'l.student_id')
      .leftJoin('geocoded_places as g', (join) =>
        join
          .on('g.uf', 'l.uf')
          .andOn('g.city_key', 'l.city_key')
          .andOn('g.neighborhood_key', 'l.neighborhood_key')
      )
      .where('s.is_active', true)
      .whereNotNull('l.neighborhood_key')
      .where((query) =>
        query
          .whereNull('g.id')
          .orWhere((stale) =>
            stale.where('g.status', 'not_found').where('g.attempted_at', '<', staleBefore!)
          )
      )
      .groupBy('l.uf', 'l.city_key', 'l.neighborhood_key')
      .select(
        'l.uf',
        'l.city_key',
        'l.neighborhood_key',
        db.raw('min(l.city) as city'),
        db.raw('min(l.neighborhood) as neighborhood')
      )
      .limit(limit)
    return rows as Place[]
  }

  static async lookup(place: Place): Promise<Lookup> {
    const url = new URL(Geocoder.options.url ?? env.get('GEOCODING_URL', DEFAULT_URL))
    url.search = new URLSearchParams({
      q: `${place.neighborhood}, ${place.city}, ${place.uf}, Brasil`,
      format: 'jsonv2',
      limit: '1',
      countrycodes: 'br',
      addressdetails: '1',
    }).toString()
    const contact =
      Geocoder.options.contact ?? env.get('GEOCODING_CONTACT', 'contato não informado')
    let response: Response
    try {
      response = await (Geocoder.options.fetcher ?? fetch)(url, {
        headers: {
          'Accept': 'application/json',
          'Accept-Language': 'pt-BR',
          'User-Agent': `Preceptoria/1.0 (${contact})`,
        },
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      return { status: 'stop' }
    }
    // 429, 5xx e erros de configuração: não marca o bairro como "não encontrado".
    if (!response.ok) return { status: 'stop' }
    const hits = (await response.json().catch(() => null)) as
      | { lat?: string; lon?: string; addresstype?: string; address?: Record<string, string> }[]
      | null
    const hit = Array.isArray(hits) ? hits[0] : null
    const latitude = Number(hit?.lat)
    const longitude = Number(hit?.lon)
    const state = hit?.address?.['ISO3166-2-lvl4']
    const inBrazil =
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= BRAZIL.minLat &&
      latitude <= BRAZIL.maxLat &&
      longitude >= BRAZIL.minLon &&
      longitude <= BRAZIL.maxLon
    if (
      !inBrazil ||
      (state && state !== `BR-${place.uf}`) ||
      !AREA_TYPES.has(hit?.addresstype ?? '')
    )
      return { status: 'not_found' }
    return { status: 'found', latitude, longitude }
  }

  static async save(place: Place, result: Exclude<Lookup, { status: 'stop' }>) {
    const keys = {
      uf: place.uf,
      city_key: place.city_key,
      neighborhood_key: place.neighborhood_key,
    }
    const values = {
      status: result.status,
      latitude: result.status === 'found' ? result.latitude : null,
      longitude: result.status === 'found' ? result.longitude : null,
      attempted_at: DateTime.utc().toSQL(),
    }
    const saved = await db.from('geocoded_places').where(keys).first()
    if (saved) await db.from('geocoded_places').where('id', saved.id).update(values)
    else await db.table('geocoded_places').insert({ ...keys, ...values })
  }
}
