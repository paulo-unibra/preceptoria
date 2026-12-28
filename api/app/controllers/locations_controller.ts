import type { HttpContext } from '@adonisjs/core/http'
import ClassroomAccess from '#services/classroom_access'
import Geocoder from '#services/geocoder'
import LocationService from '#services/location_service'
import { locationsQueryValidator } from '#validators/queries'

export default class LocationsController {
  /** Mapa do painel: estudantes por estado, cidade e bairro, dentro das turmas do usuário. */
  async index({ auth, request }: HttpContext) {
    const query = await request.validateUsing(locationsQueryValidator, { data: request.qs() })
    if (query.classroom_id) await ClassroomAccess.assert(auth.user!, query.classroom_id)
    const report = await LocationService.build(auth.user!, query.classroom_id ?? null)
    if (report.geocoding.pending > 0) Geocoder.kick()
    return report
  }
}
