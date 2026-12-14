import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import type AuditLog from '#models/audit_log'
import env from '#start/env'
import { sendWahaText, wahaConfig } from '#services/waha'
import {
  triggerEvents,
  triggerEventIds,
  type TriggerAudience,
  type TriggerEventId,
} from '#support/trigger_events'
import { whatsappPhone } from '#support/whatsapp_phone'
import { renderTriggerMessage, triggerAttendanceLabel } from '#support/trigger_message'

export const TRIGGERS = 'automation_triggers'
const EXECUTIONS = 'trigger_executions'
const DELIVERIES = 'trigger_deliveries'

export function triggerSenderConfig() {
  const testClassroomId = env.get('WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID')
  if (testClassroomId !== undefined) {
    if (!Number.isSafeInteger(testClassroomId) || testClassroomId <= 0) return null
  } else if (!env.get('WHATSAPP_TRIGGERS_ENABLED')) return null
  const config = wahaConfig()
  return config && { ...config, testClassroomId }
}

export async function queueWhatsAppTriggers(audit: AuditLog) {
  const sender = triggerSenderConfig()
  if (!audit.userId || !sender) return
  // O NFC acrescenta uma entrada de auditoria de origem além da gravação da frequência.
  if (audit.entity === 'attendances' && !audit.changes.status) return
  const event = triggerEventIds.find((id) => {
    const config = triggerEvents[id]
    return (
      config.entity === audit.entity && config.actions.some((action) => action === audit.action)
    )
  })
  if (!event) return
  const testClassroomId = sender.testClassroomId
  if (
    testClassroomId !== undefined &&
    (event !== 'attendance' || audit.classroomId !== testClassroomId)
  )
    return

  async function queue(trx: TransactionClientContract) {
    const rules = await trx
      .from(TRIGGERS)
      .where({ event, action: 'send_whatsapp', is_active: true })
      .forUpdate()
    if (!rules.length) return
    let classroomId = audit.classroomId
    if (audit.entity === 'lessons') {
      const day = await trx
        .from('lessons as l')
        .join('lesson_days as d', 'd.id', 'l.lesson_day_id')
        .where('l.id', audit.entityId)
        .select('d.classroom_id')
        .first()
      classroomId = day?.classroom_id ?? null
    }
    await trx
      .knexQuery()
      .table(EXECUTIONS)
      .insert(
        rules.map((rule) => ({
          trigger_id: rule.id,
          audit_log_id: audit.id,
          event,
          audience: rule.audience,
          classroom_id: testClassroomId ?? rule.target_classroom_id ?? classroomId,
          message: rule.message,
        }))
      )
      .onConflict(['trigger_id', 'audit_log_id'])
      .ignore()
  }

  if (audit.$trx) await queue(audit.$trx)
  else await db.transaction(queue)
}

export async function cancelPendingTrigger(trx: TransactionClientContract, triggerId: number) {
  await trx
    .from(EXECUTIONS)
    .where({ trigger_id: triggerId, status: 'pending' })
    .update({ status: 'cancelled' })
  await trx
    .from(DELIVERIES)
    .where('status', 'pending')
    .whereIn('execution_id', trx.from(EXECUTIONS).where('trigger_id', triggerId).select('id'))
    .update({ status: 'cancelled', phone: null, rendered_message: null })
}

type Execution = {
  id: number
  event: TriggerEventId
  audience: TriggerAudience
  entity_id: number
  classroom_id: number | null
  source_classroom_id: number | null
  changes: string | AuditLog['changes']
  created_at: Date | string
  message: string
}

type StudentRecipient = {
  id: number
  full_name: string
  whatsapp_phone: string | null
  classroom_name: string | null
}

async function expandExecution(execution: Execution, testClassroomId?: number) {
  await db.transaction(async (trx) => {
    const claimed = await trx
      .from(EXECUTIONS)
      .where({ id: execution.id, status: 'pending' })
      .update({ status: 'expanded' })
    if (!claimed) return

    const event = triggerEvents[execution.event]
    const students = trx
      .from('students as s')
      .leftJoin('classrooms as c', 'c.id', 's.classroom_id')
      .where('s.is_active', true)
      .select('s.id', 's.full_name', 's.whatsapp_phone', 'c.name as classroom_name')
    if (testClassroomId !== undefined) students.where('s.classroom_id', testClassroomId)
    if (event.scope === 'student') {
      const subject =
        event.entity === 'students'
          ? { student_id: execution.entity_id }
          : await trx
              .from(event.entity)
              .where('id', execution.entity_id)
              .select('student_id')
              .first()
      if (!subject) return
      students.where('s.id', subject.student_id)
    } else {
      if (execution.classroom_id === null) return
      students.where('s.classroom_id', execution.classroom_id)
    }

    const classroomId = execution.source_classroom_id ?? execution.classroom_id
    const classroom =
      classroomId && (await trx.from('classrooms').where('id', classroomId).select('name').first())
    const date =
      typeof execution.created_at === 'string'
        ? DateTime.fromSQL(execution.created_at)
        : DateTime.fromJSDate(execution.created_at)
    const changes =
      typeof execution.changes === 'string'
        ? (JSON.parse(execution.changes) as AuditLog['changes'])
        : execution.changes
    const attendance = triggerAttendanceLabel(changes.status?.new)
    const deliveries = new Map<
      string,
      { execution_id: number; phone: string; rendered_message: string }
    >()
    function addRecipient(student: StudentRecipient, phone: string, guardianName?: string) {
      const message = renderTriggerMessage(execution.message, {
        aluno: student.full_name,
        destinatario: guardianName ?? student.full_name,
        responsavel: guardianName ?? '',
        turma: classroom?.name ?? student.classroom_name ?? 'Sem turma',
        evento: event.label,
        data: date.toFormat('dd/MM/yyyy'),
        situacao_frequencia: attendance,
      })
      const key = JSON.stringify([phone, message])
      deliveries.set(key, { execution_id: execution.id, phone, rendered_message: message })
    }

    const roster: StudentRecipient[] = await students
    if (execution.audience !== 'guardians') {
      for (const student of roster)
        if (student.whatsapp_phone) addRecipient(student, student.whatsapp_phone)
    }
    if (execution.audience !== 'students' && roster.length) {
      const studentsById = new Map(roster.map((student) => [student.id, student]))
      const contacts = await trx
        .from('guardians')
        .where('is_active', true)
        .whereIn(
          'student_id',
          roster.map((student) => student.id)
        )
        .select('phone', 'student_id', 'full_name')
      for (const contact of contacts) {
        const phone = whatsappPhone(contact.phone)
        const student = studentsById.get(contact.student_id)
        if (phone && student) addRecipient(student, phone, contact.full_name)
      }
    }

    if (!deliveries.size) {
      await trx.from(EXECUTIONS).where('id', execution.id).update({ status: 'no_contacts' })
      return
    }
    const rows = Array.from(deliveries.values())
    for (let offset = 0; offset < rows.length; offset += 200) {
      await trx.table(DELIVERIES).multiInsert(rows.slice(offset, offset + 200))
    }
  })
}

export async function processWhatsAppTriggers(request: typeof fetch = fetch) {
  const config = triggerSenderConfig()
  if (!config) return

  // Uma interrupção durante o POST pode ocultar um aceite. Não reenviar esses avisos.
  await db
    .from(DELIVERIES)
    .where('status', 'sending')
    .where('claimed_at', '<', new Date(Date.now() - 120_000).toISOString())
    .update({ status: 'unknown', phone: null, rendered_message: null })

  const executions = db
    .from(`${EXECUTIONS} as e`)
    .join('audit_logs as a', 'a.id', 'e.audit_log_id')
    .where('e.status', 'pending')
    .select(
      'e.id',
      'e.event',
      'e.audience',
      'e.classroom_id',
      'e.message',
      'a.entity_id',
      'a.classroom_id as source_classroom_id',
      'a.changes',
      'a.created_at'
    )
    .orderBy('e.id')
  if (config.testClassroomId !== undefined) {
    executions.where('e.event', 'attendance').where('e.classroom_id', config.testClassroomId)
    executions.where('a.classroom_id', config.testClassroomId)
  }
  const execution: Execution | undefined = await executions.first()
  if (execution) await expandExecution(execution, config.testClassroomId)

  const deliveries = db
    .from(`${DELIVERIES} as d`)
    .join(`${EXECUTIONS} as e`, 'e.id', 'd.execution_id')
    .where('d.status', 'pending')
    .select('d.id', 'd.phone', 'd.rendered_message', 'e.message')
    .orderBy('d.id')
    .limit(10)
  if (config.testClassroomId !== undefined) {
    deliveries
      .join('audit_logs as a', 'a.id', 'e.audit_log_id')
      .where('e.event', 'attendance')
      .where('e.classroom_id', config.testClassroomId)
      .where('a.classroom_id', config.testClassroomId)
  }
  const pending = await deliveries
  for (const delivery of pending) {
    const claimed = await db
      .from(DELIVERIES)
      .where({ id: delivery.id, status: 'pending' })
      .update({ status: 'sending', claimed_at: new Date().toISOString() })
    if (!claimed) continue
    const result = await sendWahaText(
      config,
      delivery.phone,
      delivery.rendered_message ?? delivery.message,
      request
    )
    await db.from(DELIVERIES).where({ id: delivery.id, status: 'sending' }).update({
      status: result.status,
      http_status: result.httpStatus,
      message_id: result.messageId,
      phone: null,
      rendered_message: null,
    })
  }
}
