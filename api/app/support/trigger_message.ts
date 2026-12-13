import type { TriggerAudience, TriggerEventId } from '#support/trigger_events'
import type { AttendanceStatus } from '#models/attendance'

type Variable = {
  id: string
  label: string
  event?: TriggerEventId
  audience?: TriggerAudience
}

const variables = [
  { id: 'aluno', label: 'Nome do aluno' },
  { id: 'destinatario', label: 'Nome do destinatário' },
  { id: 'responsavel', label: 'Nome do responsável', audience: 'guardians' },
  { id: 'turma', label: 'Nome da turma' },
  { id: 'evento', label: 'Nome do evento' },
  { id: 'data', label: 'Data do registro' },
  { id: 'situacao_frequencia', label: 'Situação da frequência', event: 'attendance' },
] as const satisfies readonly Variable[]

export type TriggerMessageValues = Record<(typeof variables)[number]['id'], string>

export const triggerMessageVariables: readonly Variable[] = variables

const attendanceLabels: Record<AttendanceStatus, string> = {
  late: 'Atrasado(a)',
  absent: 'Ausente',
  present: 'Presente',
}

export function triggerAttendanceLabel(status: unknown) {
  return typeof status === 'string' && Object.hasOwn(attendanceLabels, status)
    ? attendanceLabels[status as AttendanceStatus]
    : ''
}

const placeholder = /\{\{\s*([^{}]+?)\s*\}\}/g

export function unavailableTriggerVariable(
  message: string,
  event: TriggerEventId,
  audience: TriggerAudience
) {
  const available = triggerMessageVariables.filter(
    (variable) =>
      (!variable.event || variable.event === event) &&
      (!variable.audience || variable.audience === audience)
  )
  for (const [token, name] of message.matchAll(placeholder)) {
    if (!available.some((variable) => variable.id === name)) return token
  }
  return null
}

export function renderTriggerMessage(message: string, values: TriggerMessageValues) {
  return message.replace(placeholder, (token, name: string) =>
    Object.hasOwn(values, name) ? values[name as keyof TriggerMessageValues] : token
  )
}
