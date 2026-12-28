import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type User from '#models/user'
import ClassroomAccess from '#services/classroom_access'
import Geocoder from '#services/geocoder'

/**
 * Onde moram os estudantes, só em contagens por estado, cidade e bairro. Não traz nome, matrícula,
 * rua nem número: quem pode ver o mapa não ganha acesso à ficha de endereço (restrita à administração).
 */
export default class LocationService {
  static async build(user: User, classroomId: number | null) {
    const ids = await ClassroomAccess.classroomIds(user)
    const students = () => {
      const query = db.from('students as s').where('s.is_active', true)
      if (ids !== null) query.whereIn('s.classroom_id', ids.length ? ids : [-1])
      if (classroomId) query.where('s.classroom_id', classroomId)
      return query
    }

    const [{ total }] = await students().count('* as total')
    const cityRows = await students()
      .join('student_locations as l', 'l.student_id', 's.id')
      .groupBy('l.uf', 'l.city_key')
      .select('l.uf', 'l.city_key', db.raw('min(l.city) as city'), db.raw('count(*) as students'))
    const neighborhoodRows = await students()
      .join('student_locations as l', 'l.student_id', 's.id')
      .leftJoin('geocoded_places as g', (join) =>
        join
          .on('g.uf', 'l.uf')
          .andOn('g.city_key', 'l.city_key')
          .andOn('g.neighborhood_key', 'l.neighborhood_key')
      )
      .whereNotNull('l.neighborhood_key')
      .groupBy(
        'l.uf',
        'l.city_key',
        'l.neighborhood_key',
        'g.latitude',
        'g.longitude',
        'g.status',
        'g.attempted_at'
      )
      .select(
        'l.uf',
        'l.city_key',
        'l.neighborhood_key',
        'g.latitude',
        'g.longitude',
        'g.status',
        'g.attempted_at',
        db.raw('min(l.neighborhood) as neighborhood'),
        db.raw('count(*) as students')
      )

    const cities = cityRows
      .map((row) => ({
        uf: String(row.uf),
        city: String(row.city),
        city_key: String(row.city_key),
        students: Number(row.students),
      }))
      .sort((a, b) => b.students - a.students || a.city.localeCompare(b.city, 'pt-BR'))

    const byState = new Map<string, number>()
    for (const city of cities) byState.set(city.uf, (byState.get(city.uf) ?? 0) + city.students)
    const located = [...byState.values()].reduce((sum, count) => sum + count, 0)

    const neighborhoods = neighborhoodRows
      .map((row) => ({
        uf: String(row.uf),
        city_key: String(row.city_key),
        key: String(row.neighborhood_key),
        name: String(row.neighborhood),
        students: Number(row.students),
        latitude: row.status === 'found' ? Number(row.latitude) : null,
        longitude: row.status === 'found' ? Number(row.longitude) : null,
        lookup_pending: Geocoder.needsLookup(row.status ?? null, row.attempted_at),
      }))
      .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name, 'pt-BR'))
    const pending = neighborhoods.filter((item) => item.lookup_pending).length

    return {
      generated_at: DateTime.utc().toISO(),
      totals: { students: Number(total), located, without_location: Number(total) - located },
      states: [...byState.entries()]
        .map(([uf, count]) => ({ uf, students: count }))
        .sort((a, b) => b.students - a.students || a.uf.localeCompare(b.uf)),
      cities,
      neighborhoods: neighborhoods.map(({ lookup_pending: _pending, ...item }) => item),
      geocoding: { enabled: Geocoder.enabled(), pending: Geocoder.enabled() ? pending : 0 },
    }
  }
}
