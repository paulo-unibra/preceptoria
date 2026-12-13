import type { AuditAction } from '#models/audit_log'

type Event = {
  label: string
  entity: string
  actions: AuditAction[]
  scope: 'student' | 'classroom' | 'selected_classroom'
}

export const triggerEvents = {
  attendance: {
    label: 'Registrar frequência',
    entity: 'attendances',
    actions: ['create', 'update'],
    scope: 'student',
  },
  checklist: {
    label: 'Realizar checklist de fardamento',
    entity: 'uniform_checks',
    actions: ['create', 'update'],
    scope: 'student',
  },
  classroom_created: {
    label: 'Criar turma',
    entity: 'classrooms',
    actions: ['create'],
    scope: 'selected_classroom',
  },
  classroom_updated: {
    label: 'Alterar turma',
    entity: 'classrooms',
    actions: ['update'],
    scope: 'classroom',
  },
  student_created: {
    label: 'Cadastrar aluno',
    entity: 'students',
    actions: ['create'],
    scope: 'student',
  },
  student_updated: {
    label: 'Alterar cadastro do aluno',
    entity: 'students',
    actions: ['update'],
    scope: 'student',
  },
  guardian_saved: {
    label: 'Cadastrar ou alterar responsável',
    entity: 'guardians',
    actions: ['create', 'update'],
    scope: 'student',
  },
  lesson_day: {
    label: 'Registrar ou alterar diário de aulas',
    entity: 'lesson_days',
    actions: ['create', 'update'],
    scope: 'classroom',
  },
  lesson: {
    label: 'Registrar ou alterar tempo de aula',
    entity: 'lessons',
    actions: ['create', 'update'],
    scope: 'classroom',
  },
  occurrence: {
    label: 'Registrar, alterar ou cancelar FO',
    entity: 'occurrences',
    actions: ['create', 'update', 'cancel'],
    scope: 'student',
  },
  observation: {
    label: 'Registrar, alterar ou cancelar observação',
    entity: 'student_observations',
    actions: ['create', 'update', 'cancel'],
    scope: 'student',
  },
  notification: {
    label: 'Registrar, alterar ou cancelar notificação',
    entity: 'notifications',
    actions: ['create', 'update', 'cancel'],
    scope: 'student',
  },
  referral: {
    label: 'Registrar, alterar ou cancelar encaminhamento',
    entity: 'referrals',
    actions: ['create', 'update', 'cancel'],
    scope: 'student',
  },
  classroom_event: {
    label: 'Registrar ou alterar acontecimento da turma',
    entity: 'classroom_events',
    actions: ['create', 'update'],
    scope: 'classroom',
  },
  import_students: {
    label: 'Importar fichas de alunos',
    entity: 'student_imports',
    actions: ['create'],
    scope: 'classroom',
  },
  nfc_card: {
    label: 'Vincular ou revogar cartão NFC',
    entity: 'student_nfc_cards',
    actions: ['update'],
    scope: 'student',
  },
  user_saved: {
    label: 'Cadastrar ou alterar usuário',
    entity: 'users',
    actions: ['create', 'update'],
    scope: 'selected_classroom',
  },
  settings_updated: {
    label: 'Alterar configurações',
    entity: 'settings',
    actions: ['create', 'update'],
    scope: 'selected_classroom',
  },
  ra_code_updated: {
    label: 'Alterar código de RA',
    entity: 'ra_codes',
    actions: ['update'],
    scope: 'selected_classroom',
  },
} satisfies Record<string, Event>

export type TriggerEventId = keyof typeof triggerEvents
export const triggerEventIds = Object.keys(triggerEvents) as TriggerEventId[]

export const triggerAudiences = ['students', 'guardians', 'both'] as const
export type TriggerAudience = (typeof triggerAudiences)[number]
export const triggerAudienceLabels: Record<TriggerAudience, string> = {
  students: 'Alunos',
  guardians: 'Responsáveis',
  both: 'Alunos e responsáveis',
}
