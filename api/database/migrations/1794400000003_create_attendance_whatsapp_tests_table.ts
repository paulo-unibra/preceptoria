import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('attendance_whatsapp_tests', (table) => {
      table
        .integer('attendance_id')
        .primary()
        .references('id')
        .inTable('attendances')
        .onDelete('CASCADE')
      table.string('status', 12).notNullable().defaultTo('pending')
      table.integer('http_status').nullable()
      table.index(['status', 'attendance_id'])
    })
  }

  async down() {
    this.schema.dropTable('attendance_whatsapp_tests')
  }
}
