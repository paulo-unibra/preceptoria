import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'attendance_whatsapp_tests'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('provider', 8).notNullable().defaultTo('meta')
      table.string('waha_message_id', 255).nullable()
    })
  }

  async down() {
    // Evita que a versão anterior envie pela Meta avisos pendentes do WAHA.
    this.defer(async (db) => {
      await db
        .from(this.tableName)
        .where({ provider: 'waha', status: 'pending' })
        .update({ status: 'failed' })
    })
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumns('provider', 'waha_message_id')
    })
  }
}
