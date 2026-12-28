import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import Classroom from '#models/classroom'
import { API, makeClassroom, makeUser } from '#tests/helpers'

test.group('Turmas: cadastro pela administração', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('só a administração cria e altera turmas', async ({ client }) => {
    const room = await makeClassroom('9º ANO A')
    const coordination = await makeUser('coordenacao', [room])
    const preceptor = await makeUser('preceptor', [room])
    const body = { name: '8º ANO B', school_year: 2026 }
    ;(await client.post(`${API}/classrooms`).json(body)).assertStatus(401)
    for (const user of [coordination, preceptor]) {
      ;(await client.post(`${API}/classrooms`).json(body).loginAs(user)).assertStatus(403)
      ;(
        await client.patch(`${API}/classrooms/${room.id}`).json({ name: 'X' }).loginAs(user)
      ).assertStatus(403)
    }
  })

  test('cria a turma e devolve os dados', async ({ client, assert }) => {
    const admin = await makeUser('admin')
    const response = await client
      .post(`${API}/classrooms`)
      .json({ name: '  8º ANO B  ', school_year: 2026, shift: 'morning' })
      .loginAs(admin)
    response.assertStatus(201)
    assert.equal(response.body().classroom.name, '8º ANO B')
    assert.equal(response.body().classroom.shift, 'morning')
    assert.isTrue(response.body().classroom.is_active)
  })

  test('recusa nome igual e nome equivalente ("9° A" = "9º ANO A") no mesmo ano', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    await makeClassroom('9º ANO A') // ano letivo 2026
    const same = await client
      .post(`${API}/classrooms`)
      .json({ name: '9º ANO A', school_year: 2026 })
      .loginAs(admin)
    same.assertStatus(422)
    assert.equal(same.body().errors[0].field, 'name')
    assert.include(same.body().errors[0].message, 'com este nome')

    for (const name of ['9° A', '9ª ANO A', '9 a']) {
      const response = await client
        .post(`${API}/classrooms`)
        .json({ name, school_year: 2026 })
        .loginAs(admin)
      response.assertStatus(422)
    }
    const equivalent = await client
      .post(`${API}/classrooms`)
      .json({ name: '9° A', school_year: 2026 })
      .loginAs(admin)
    assert.include(equivalent.body().errors[0].message, '"9º ANO A"')
  })

  test('o mesmo nome em outro ano letivo é permitido', async ({ client }) => {
    const admin = await makeUser('admin')
    await makeClassroom('9º ANO A')
    ;(
      await client
        .post(`${API}/classrooms`)
        .json({ name: '9º ANO A', school_year: 2027 })
        .loginAs(admin)
    ).assertStatus(201)
  })

  test('nome sem letras nem números é recusado', async ({ client, assert }) => {
    const admin = await makeUser('admin')
    const response = await client
      .post(`${API}/classrooms`)
      .json({ name: '---', school_year: 2026 })
      .loginAs(admin)
    response.assertStatus(422)
    assert.include(response.body().errors[0].message, 'letra ou número')
  })

  test('editar para um nome já usado dá erro de validação, não erro do servidor', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    await makeClassroom('9º ANO A')
    const other = await makeClassroom('9º ANO B')
    const clash = await client
      .patch(`${API}/classrooms/${other.id}`)
      .json({ name: '9° A' })
      .loginAs(admin)
    clash.assertStatus(422)
    assert.include(clash.body().errors[0].message, 'equivalente')

    const year = await client
      .patch(`${API}/classrooms/${other.id}`)
      .json({ name: '9º ANO A' })
      .loginAs(admin)
    year.assertStatus(422)
  })

  test('editar a própria turma (corrigir grafia, turno, situação) é permitido', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom('9º ANO A')
    const response = await client
      .patch(`${API}/classrooms/${room.id}`)
      .json({ name: '9° ANO A', shift: 'afternoon', is_active: false })
      .loginAs(admin)
    response.assertStatus(200)
    await room.refresh()
    assert.equal(room.name, '9° ANO A')
    assert.equal(room.shift, 'afternoon')
    assert.isFalse(room.isActive)
    // mudar só o turno não dispara checagem de nome
    ;(
      await client.patch(`${API}/classrooms/${room.id}`).json({ shift: null }).loginAs(admin)
    ).assertStatus(200)
  })

  test('a listagem traz a contagem de equipe só para a administração', async ({
    client,
    assert,
  }) => {
    const room = await makeClassroom('9º ANO A')
    const admin = await makeUser('admin')
    await makeUser('preceptor', [room])
    const coordination = await makeUser('coordenacao', [room])
    const asAdmin = await client.get(`${API}/classrooms`).loginAs(admin)
    assert.equal(asAdmin.body().data[0].users_count, 2)
    const asCoordination = await client.get(`${API}/classrooms`).loginAs(coordination)
    assert.notProperty(asCoordination.body().data[0], 'users_count')
  })
})

test.group('Turmas: equipe (vínculo usuário e turma)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('só a administração vê e altera a equipe', async ({ client }) => {
    const room = await makeClassroom()
    const coordination = await makeUser('coordenacao', [room])
    ;(await client.get(`${API}/classrooms/${room.id}/users`).loginAs(coordination)).assertStatus(
      403
    )
    ;(
      await client
        .put(`${API}/classrooms/${room.id}/users`)
        .json({ user_ids: [] })
        .loginAs(coordination)
    ).assertStatus(403)
  })

  test('define a equipe, devolve a lista e audita cada pessoa afetada', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom('9º ANO A')
    const other = await makeClassroom('8º ANO B')
    const ana = await makeUser('preceptor', [other])
    const bia = await makeUser('coordenacao')
    const caio = await makeUser('preceptor', [room])

    const response = await client
      .put(`${API}/classrooms/${room.id}/users`)
      .json({ user_ids: [ana.id, bia.id, 99999] })
      .loginAs(admin)
    response.assertStatus(200)
    assert.sameMembers(
      response.body().data.map((user: any) => user.id),
      [ana.id, bia.id]
    )
    assert.notProperty(response.body().data[0], 'password')

    // Ana manteve a outra turma; Caio saiu desta; Bia entrou.
    const links = await db.from('classroom_user').select('user_id', 'classroom_id')
    const roomsOf = (id: number) =>
      links
        .filter((row) => row.user_id === id)
        .map((row) => row.classroom_id)
        .sort()
    assert.deepEqual(roomsOf(ana.id), [room.id, other.id].sort())
    assert.deepEqual(roomsOf(bia.id), [room.id])
    assert.deepEqual(roomsOf(caio.id), [])

    const logs = await db.from('audit_logs').where('entity', 'users').orderBy('id')
    assert.sameMembers(
      logs.map((log) => log.entity_id),
      [ana.id, bia.id, caio.id]
    )
    const anaLog = logs.find((log) => log.entity_id === ana.id)
    const changes = typeof anaLog.changes === 'string' ? JSON.parse(anaLog.changes) : anaLog.changes
    assert.deepEqual(changes.classroom_ids.old, [other.id])
    assert.deepEqual(changes.classroom_ids.new, [room.id, other.id].sort())
    assert.lengthOf(
      await db
        .from('audit_logs')
        .where({ entity: 'classrooms', entity_id: room.id, action: 'update' }),
      1
    )

    const listed = await client.get(`${API}/classrooms/${room.id}/users`).loginAs(admin)
    assert.lengthOf(listed.body().data, 2)
  })

  test('repetir a mesma equipe não gera auditoria nem altera nada', async ({ client, assert }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom()
    const ana = await makeUser('preceptor', [room])
    const response = await client
      .put(`${API}/classrooms/${room.id}/users`)
      .json({ user_ids: [ana.id] })
      .loginAs(admin)
    response.assertStatus(200)
    assert.lengthOf(await db.from('audit_logs').where('entity', 'users'), 0)
  })

  test('lista vazia remove toda a equipe; turma inexistente dá 404', async ({ client, assert }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom()
    await makeUser('preceptor', [room])
    const response = await client
      .put(`${API}/classrooms/${room.id}/users`)
      .json({ user_ids: [] })
      .loginAs(admin)
    assert.lengthOf(response.body().data, 0)
    assert.equal((await Classroom.findOrFail(room.id)).id, room.id)
    ;(await client.get(`${API}/classrooms/999999/users`).loginAs(admin)).assertStatus(404)
  })
})
