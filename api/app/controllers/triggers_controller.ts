import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import vine from '@vinejs/vine'
import { cancelPendingTrigger, TRIGGERS, triggerSenderConfig } from '#services/whatsapp_triggers'
import { invalid } from '#support/errors'
import {
  triggerAudienceLabels,
  triggerAudiences,
  triggerEventIds,
  triggerEvents,
} from '#support/trigger_events'
import { triggerMessageVariables, unavailableTriggerVariable } from '#support/trigger_message'

const validator = vine.compile(
  vine.object({
    event: vine.enum(triggerEventIds),
    action: vine.enum(['send_whatsapp'] as const),
    audience: vine.enum(triggerAudiences),
    target_classroom_id: vine.number().positive().withoutDecimals().optional().nullable(),
    message: vine.string().trim().minLength(1).maxLength(4096),
    is_active: vine.boolean(),
  })
)

async function triggerInput(request: HttpContext['request']) {
  const input = await request.validateUsing(validator)
  const unavailable = unavailableTriggerVariable(input.message, input.event, input.audience)
  if (unavailable)
    throw invalid(`A variável ${unavailable} não está disponível para este evento e destinatário.`)
  if (triggerEvents[input.event].scope !== 'selected_classroom') {
    return { ...input, target_classroom_id: null }
  }
  const classroom =
    input.target_classroom_id &&
    (await db.from('classrooms').where('id', input.target_classroom_id).first())
  if (!classroom || (input.is_active && !classroom.is_active)) {
    throw invalid('Selecione uma turma ativa para receber a mensagem.')
  }
  return { ...input, target_classroom_id: classroom.id }
}

function serialize<T extends { is_active: boolean | number }>(row: T) {
  return { ...row, is_active: Boolean(row.is_active) }
}

export default class TriggersController {
  async index() {
    const rows = await db.from(TRIGGERS).select('*').orderBy('id', 'desc')
    const events = triggerEventIds.map((id) => ({
      id,
      label: triggerEvents[id].label,
      scope: triggerEvents[id].scope,
    }))
    const audiences = triggerAudiences.map((id) => ({ id, label: triggerAudienceLabels[id] }))
    return {
      events,
      audiences,
      variables: triggerMessageVariables,
      data: rows.map(serialize),
      sending_enabled: Boolean(triggerSenderConfig()),
    }
  }

  async store({ request, response }: HttpContext) {
    const input = await triggerInput(request)
    const [row] = await db.transaction((trx) =>
      trx.knexQuery().table(TRIGGERS).insert(input).returning('*')
    )
    return response.created({ trigger: serialize(row) })
  }

  async update({ request, params, response }: HttpContext) {
    const input = await triggerInput(request)
    const row = await db.transaction(async (trx) => {
      const [updated] = await trx
        .knexQuery()
        .table(TRIGGERS)
        .where('id', params.id)
        .update(input)
        .returning('*')
      if (updated && !input.is_active) await cancelPendingTrigger(trx, updated.id)
      return updated
    })
    if (!row)
      return response.notFound({
        errors: [{ message: 'Gatilho não encontrado.', code: 'E_NOT_FOUND' }],
      })
    return { trigger: serialize(row) }
  }
}
