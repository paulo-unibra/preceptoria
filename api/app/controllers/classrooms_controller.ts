import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Classroom from '#models/classroom'
import Student from '#models/student'
import User from '#models/user'
import AuditService from '#services/audit_service'
import ClassroomAccess from '#services/classroom_access'
import {
  createClassroomValidator,
  syncClassroomUsersValidator,
  updateClassroomValidator,
} from '#validators/admin'
import { classroomKey } from '#support/classroom_name'
import { boolParam, pageParams } from '#support/query'

const unique = (message: string) => ({
  errors: [{ field: 'name', message, code: 'E_UNIQUE' }],
})

/**
 * Turma que já ocupa este nome no ano letivo. Usa a mesma regra da importação das fichas:
 * "9º ANO A" e "9° A" são a mesma turma. Devolve a mensagem do conflito, ou null se estiver livre.
 */
async function nameConflict(name: string, schoolYear: number, exceptId?: number) {
  const key = classroomKey(name)
  const sameYear = await Classroom.query().where('school_year', schoolYear)
  const found = sameYear.find(
    (item) =>
      item.id !== exceptId && (item.name === name || (key && classroomKey(item.name) === key))
  )
  if (!found) return null
  return found.name === name
    ? 'Já existe uma turma com este nome neste ano letivo.'
    : `Já existe uma turma equivalente neste ano letivo: "${found.name}".`
}

export default class ClassroomsController {
  async index({ auth, request }: HttpContext) {
    const isAdmin = auth.user!.role === 'admin'
    const query = Classroom.query()
      .withCount('students', (q) => q.where('is_active', true))
      .orderBy('school_year', 'desc')
      .orderBy('name')
    // A equipe de cada turma só interessa à administração, que a gerencia.
    if (isAdmin) query.withCount('users')
    await ClassroomAccess.scope(query, auth.user!, 'id')
    const active = boolParam(request.input('is_active'))
    if (active !== undefined) query.where('is_active', active)
    if (request.input('school_year'))
      query.where('school_year', Number(request.input('school_year')))
    const classrooms = await query
    return {
      data: classrooms.map((c) => ({
        ...c.serialize(),
        students_count: Number(c.$extras.students_count),
        ...(isAdmin && { users_count: Number(c.$extras.users_count) }),
      })),
    }
  }

  async show({ auth, params }: HttpContext) {
    const classroom = await Classroom.findOrFail(params.id)
    await ClassroomAccess.assert(auth.user!, classroom.id)
    return { classroom }
  }

  async store({ request, response }: HttpContext) {
    const data = await request.validateUsing(createClassroomValidator)
    if (!classroomKey(data.name))
      return response.unprocessableEntity(
        unique('O nome da turma precisa ter pelo menos uma letra ou número.')
      )
    const conflict = await nameConflict(data.name, data.school_year)
    if (conflict) return response.unprocessableEntity(unique(conflict))
    const classroom = await Classroom.create({
      name: data.name,
      schoolYear: data.school_year,
      shift: data.shift ?? null,
      isActive: data.is_active ?? true,
    })
    return response.created({ classroom })
  }

  async update({ params, request, response }: HttpContext) {
    const classroom = await Classroom.findOrFail(params.id)
    const data = await request.validateUsing(updateClassroomValidator)
    if (data.name !== undefined || data.school_year !== undefined) {
      const name = data.name ?? classroom.name
      if (!classroomKey(name))
        return response.unprocessableEntity(
          unique('O nome da turma precisa ter pelo menos uma letra ou número.')
        )
      const conflict = await nameConflict(
        name,
        data.school_year ?? classroom.schoolYear,
        classroom.id
      )
      if (conflict) return response.unprocessableEntity(unique(conflict))
    }
    classroom.merge({
      ...(data.name !== undefined && { name: data.name }),
      ...(data.school_year !== undefined && { schoolYear: data.school_year }),
      ...(data.shift !== undefined && { shift: data.shift }),
      ...(data.is_active !== undefined && { isActive: data.is_active }),
    })
    await classroom.save()
    return { classroom }
  }

  /** Equipe da turma: preceptores que a atendem e coordenadores que a gerem (administração). */
  async users({ params }: HttpContext) {
    const classroom = await Classroom.findOrFail(params.id)
    return { data: await ClassroomsController.team(classroom) }
  }

  /**
   * Define a equipe da turma (substitui a lista atual). É o mesmo vínculo de `PUT users/:id/classrooms`,
   * visto pelo lado da turma; cada pessoa afetada recebe um registro de auditoria.
   */
  async syncUsers({ params, request }: HttpContext) {
    const classroom = await Classroom.findOrFail(params.id)
    const { user_ids } = await request.validateUsing(syncClassroomUsersValidator)
    const next = (await User.query().whereIn('id', user_ids).select('id')).map((u) => u.id).sort()
    const previous = (await classroom.related('users').query().select('users.id'))
      .map((u) => u.id)
      .sort()
    const affected = [
      ...previous.filter((id) => !next.includes(id)),
      ...next.filter((id) => !previous.includes(id)),
    ]

    if (affected.length) {
      const rows = await db
        .from('classroom_user')
        .whereIn('user_id', affected)
        .select('user_id', 'classroom_id')
      await classroom.related('users').sync(next)
      for (const id of affected) {
        const before = rows
          .filter((row) => row.user_id === id)
          .map((row) => row.classroom_id as number)
          .sort()
        const after = (
          next.includes(id) ? [...before, classroom.id] : before.filter((c) => c !== classroom.id)
        ).sort()
        await AuditService.record('users', id, 'update', {
          classroom_ids: { old: before, new: after },
        })
      }
      await AuditService.record(
        'classrooms',
        classroom.id,
        'update',
        { user_ids: { old: previous, new: next } },
        classroom.id
      )
    }
    return { data: await ClassroomsController.team(classroom) }
  }

  private static async team(classroom: Classroom) {
    const users = await classroom.related('users').query().orderBy('full_name')
    return users.map((u) => ({
      id: u.id,
      full_name: u.fullName,
      email: u.email,
      role: u.role,
      is_active: u.isActive,
    }))
  }

  /** RF-04 — aba "Enturmação": relação de estudantes da turma. */
  async students({ auth, params, request }: HttpContext) {
    const classroom = await Classroom.findOrFail(params.id)
    await ClassroomAccess.assert(auth.user!, classroom.id)
    const { page, perPage } = pageParams(request, 100)
    const query = Student.query().where('classroom_id', classroom.id).orderBy('full_name')
    const active = boolParam(request.input('is_active'))
    query.where('is_active', active ?? true)
    if (request.input('q')) query.whereLike('full_name', `%${request.input('q')}%`)
    return { classroom, students: await query.paginate(page, perPage) }
  }
}
