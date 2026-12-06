import { afterSave, beforeSave, column, belongsTo } from '@adonisjs/lucid/orm'
import { booleanColumn } from '#support/columns'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import type { DateTime } from 'luxon'
import AuditedModel from '#models/audited_model'
import Student from '#models/student'
import { queueAttendanceWhatsAppTest } from '#services/attendance_whatsapp_test'

export type AttendanceStatus = 'present' | 'absent' | 'late'
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['present', 'absent', 'late']

export default class Attendance extends AuditedModel {
  private changedToPresent = false

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare studentId: number

  @column()
  declare classroomId: number

  @column.date()
  declare date: DateTime

  @column()
  declare status: AttendanceStatus

  @column()
  declare arrivalTime: string | null

  @booleanColumn()
  declare isJustified: boolean

  @column()
  declare note: string | null

  @belongsTo(() => Student)
  declare student: BelongsTo<typeof Student>

  @beforeSave()
  static rememberPresenceChange(attendance: Attendance) {
    attendance.changedToPresent = attendance.$dirty.status === 'present'
  }

  @afterSave()
  static async queuePresenceTest(attendance: Attendance) {
    if (attendance.changedToPresent && attendance.$trx) {
      await queueAttendanceWhatsAppTest(attendance.$trx, attendance.id, attendance.classroomId)
    }
  }
}
