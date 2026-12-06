import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'attendance_whatsapp_tests'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.uuid('callback_key').nullable().unique()
      table.string('meta_message_id', 255).nullable().unique()
      table.string('delivery_status', 12).nullable()
      table.integer('request_error_code').nullable()
      table.integer('delivery_error_code').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(['callback_key'])
      table.dropUnique(['meta_message_id'])
      table.dropColumns(
        'callback_key',
        'meta_message_id',
        'delivery_status',
        'request_error_code',
        'delivery_error_code'
      )
    })
  }
}
