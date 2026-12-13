import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('trigger_deliveries', (table) => {
      table.text('rendered_message').nullable()
    })
  }

  async down() {
    this.schema.alterTable('trigger_deliveries', (table) => {
      table.dropColumn('rendered_message')
    })
  }
}
