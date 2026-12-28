import { BaseSchema } from '@adonisjs/lucid/schema'
import { importedLocation } from '#support/student_location'
import type { ImportedProfile } from '../../app/types/student_import.js'

export default class extends BaseSchema {
  async up() {
    // Cidade, UF e bairro do estudante, copiados da ficha importada para alimentar o mapa do
    // painel sem ler a ficha completa. Rua, número e complemento não são copiados.
    this.schema.createTable('student_locations', (table) => {
      table
        .integer('student_id')
        .unsigned()
        .primary()
        .references('id')
        .inTable('students')
        .onDelete('CASCADE')
      table.string('uf', 2).notNullable()
      table.string('city', 120).notNullable()
      table.string('city_key', 120).notNullable()
      table.string('neighborhood', 120).nullable()
      table.string('neighborhood_key', 120).nullable()
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.index(['uf', 'city_key'])
    })

    // Posição aproximada de cada bairro (só "bairro, cidade, UF"; nenhum dado de estudante).
    this.schema.createTable('geocoded_places', (table) => {
      table.increments('id')
      table.string('uf', 2).notNullable()
      table.string('city_key', 120).notNullable()
      table.string('neighborhood_key', 120).notNullable()
      table.double('latitude').nullable()
      table.double('longitude').nullable()
      table.string('status', 10).notNullable()
      table.timestamp('attempted_at').notNullable().defaultTo(this.now())
      table.unique(['uf', 'city_key', 'neighborhood_key'])
    })

    this.defer(async (db) => {
      const latest = db
        .from('student_import_entries')
        .whereNotNull('student_id')
        .groupBy('student_id')
        .max('id')
      const entries = await db
        .from('student_import_entries')
        .whereIn('id', latest)
        .select('student_id', 'profile')
      for (const entry of entries) {
        const profile: ImportedProfile =
          typeof entry.profile === 'string' ? JSON.parse(entry.profile) : entry.profile
        const location = importedLocation(profile)
        if (!location) continue
        await db.table('student_locations').insert({
          student_id: entry.student_id,
          uf: location.uf,
          city: location.city,
          city_key: location.cityKey,
          neighborhood: location.neighborhood,
          neighborhood_key: location.neighborhoodKey,
        })
      }
    })
  }

  async down() {
    this.schema.dropTable('geocoded_places')
    this.schema.dropTable('student_locations')
  }
}
