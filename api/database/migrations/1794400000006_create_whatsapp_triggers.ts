import { BaseSchema } from '@adonisjs/lucid/schema'
import { importedWhatsAppPhone } from '#support/whatsapp_phone'
import type { ImportedProfile } from '../../app/types/student_import.js'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('students', (table) => {
      table.string('whatsapp_phone', 16).nullable()
    })

    this.schema.createTable('automation_triggers', (table) => {
      table.increments('id')
      table.string('event', 40).notNullable()
      table.string('action', 32).notNullable()
      table.string('audience', 12).notNullable()
      table
        .integer('target_classroom_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('classrooms')
      table.text('message').notNullable()
      table.boolean('is_active').notNullable().defaultTo(false)
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.index(['event', 'is_active'])
    })

    this.schema.createTable('trigger_executions', (table) => {
      table.increments('id')
      table
        .integer('trigger_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('automation_triggers')
      table.integer('audit_log_id').unsigned().notNullable().references('id').inTable('audit_logs')
      table.string('event', 40).notNullable()
      table.string('audience', 12).notNullable()
      table.integer('classroom_id').unsigned().nullable()
      table.text('message').notNullable()
      table.string('status', 15).notNullable().defaultTo('pending')
      table.unique(['trigger_id', 'audit_log_id'])
      table.index(['status', 'id'])
    })

    this.schema.createTable('trigger_deliveries', (table) => {
      table.increments('id')
      table
        .integer('execution_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('trigger_executions')
      table.string('phone', 15).nullable()
      table.string('status', 15).notNullable().defaultTo('pending')
      table.timestamp('claimed_at').nullable()
      table.integer('http_status').nullable()
      table.string('message_id', 255).nullable()
      table.index(['status', 'id'])
      table.index(['execution_id', 'status'])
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
        const phone = importedWhatsAppPhone(profile)
        if (phone)
          await db.from('students').where('id', entry.student_id).update({ whatsapp_phone: phone })
      }
    })
  }

  async down() {
    this.schema.dropTable('trigger_deliveries')
    this.schema.dropTable('trigger_executions')
    this.schema.dropTable('automation_triggers')
    this.schema.alterTable('students', (table) => table.dropColumn('whatsapp_phone'))
  }
}
