import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import Guardian from '#models/guardian'
import env from '#start/env'
import { processWhatsAppTriggers } from '#services/whatsapp_triggers'
import { API, makeClassroom, makeStudent, makeUser, today } from '#tests/helpers'

test.group('Gatilhos de WhatsApp', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    const previous = env.get('WHATSAPP_TRIGGERS_ENABLED')
    const url = env.get('WHATSAPP_WAHA_URL')
    const key = env.get('WHATSAPP_WAHA_API_KEY')
    const session = env.get('WHATSAPP_WAHA_SESSION')
    env.set('WHATSAPP_TRIGGERS_ENABLED', true)
    env.set('WHATSAPP_WAHA_URL', 'http://127.0.0.1:3000')
    env.set('WHATSAPP_WAHA_API_KEY', 'teste-gatilhos')
    env.set('WHATSAPP_WAHA_SESSION', 'session_gatilhos')
    return () => {
      env.set('WHATSAPP_TRIGGERS_ENABLED', previous ?? false)
      env.set('WHATSAPP_WAHA_URL', url ?? '')
      env.set('WHATSAPP_WAHA_API_KEY', key ?? '')
      env.set('WHATSAPP_WAHA_SESSION', session ?? '')
    }
  })

  test('só admin configura e o envio usa os contatos do aluno da frequência', async ({
    client,
    assert,
  }) => {
    const classroom = await makeClassroom()
    const admin = await makeUser('admin')
    const teacher = await makeUser('preceptor', [classroom])
    const student = await makeStudent(classroom)
    const otherStudent = await makeStudent(classroom)
    const rule = {
      event: 'attendance',
      action: 'send_whatsapp',
      audience: 'both',
      message: '{{ aluno }} · {{turma}} · {{situacao_frequencia}}',
      is_active: true,
    }
    const forbidden = await client.post(`${API}/triggers`).loginAs(teacher).json(rule)
    forbidden.assertStatus(403)
    const studentUpdate = await client
      .patch(`${API}/students/${student.id}`)
      .loginAs(admin)
      .json({ whatsapp_phone: '+55 11 98765-0001' })
    studentUpdate.assertStatus(200)
    const studentDetail = await client.get(`${API}/students/${student.id}`).loginAs(teacher)
    assert.notProperty(studentDetail.body().student, 'whatsapp_phone')

    for (const [studentId, phone, isActive] of [
      [student.id, '(11) 98765-0001', true],
      [student.id, '(11) 98765-0002', true],
      [student.id, '(11) 98765-0003', false],
      [otherStudent.id, '(11) 98765-0004', true],
    ] as const)
      await Guardian.create({ studentId, fullName: 'Responsável fictício', phone, isActive })

    const created = await client.post(`${API}/triggers`).loginAs(admin).json(rule)
    created.assertStatus(201)
    assert.isTrue(created.body().trigger.is_active)
    const attendance = {
      classroom_id: classroom.id,
      start_time: '07:30',
      date: today(),
    }
    for (const status of ['present', 'present', 'late', 'absent']) {
      const saved = await client
        .put(`${API}/attendances/bulk`)
        .loginAs(teacher)
        .json({
          ...attendance,
          records: [{ student_id: student.id, status }],
        })
      saved.assertStatus(200)
    }

    const sent: object[] = []
    const transport: typeof fetch = async (input, options) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/contacts/check-exists') {
        assert.equal(url.searchParams.get('session'), 'session_gatilhos')
        return Response.json({
          numberExists: true,
          chatId: `${url.searchParams.get('phone')}@c.us`,
        })
      }
      assert.equal(url.pathname, '/api/sendText')
      sent.push(JSON.parse(String(options?.body)))
      return Response.json({ id: 'id-gatilho-teste' })
    }
    await processWhatsAppTriggers(transport)
    await processWhatsAppTriggers(transport)
    await processWhatsAppTriggers(transport)
    await processWhatsAppTriggers(transport)
    const written = ['Presente', 'Atrasado(a)', 'Ausente']
    assert.sameDeepMembers(
      sent,
      written.flatMap((status) =>
        ['5511987650001', '5511987650002'].map((number) => ({
          session: 'session_gatilhos',
          chatId: `${number}@c.us`,
          text: `${student.fullName} · ${classroom.name} · ${status}`,
        }))
      )
    )
    const finished = await db
      .from('trigger_deliveries')
      .select('status', 'phone', 'rendered_message')
    assert.deepEqual(
      finished,
      Array.from({ length: 6 }, () => ({
        status: 'accepted',
        phone: null,
        rendered_message: null,
      }))
    )
  })

  test('modo de teste envia a frequência somente da turma indicada', async ({ client, assert }) => {
    const testClassroom = await makeClassroom()
    const otherClassroom = await makeClassroom()
    const admin = await makeUser('admin')
    const teacher = await makeUser('preceptor', [testClassroom, otherClassroom])
    const testStudent = await makeStudent(testClassroom)
    const otherStudent = await makeStudent(otherClassroom)
    for (const [student, phone] of [
      [testStudent, '(11) 98765-0010'],
      [otherStudent, '(11) 98765-0011'],
    ] as const)
      await Guardian.create({
        studentId: student.id,
        fullName: 'Responsável fictício',
        phone,
        isActive: true,
      })
    const rule = {
      event: 'attendance',
      action: 'send_whatsapp',
      audience: 'guardians',
      message: '{{aluno}}',
      is_active: true,
    }
    ;(await client.post(`${API}/triggers`).loginAs(admin).json(rule)).assertStatus(201)

    const previousEnabled = env.get('WHATSAPP_TRIGGERS_ENABLED')
    const previousClassroom = env.get('WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID')
    env.set('WHATSAPP_TRIGGERS_ENABLED', false)
    env.set('WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID', testClassroom.id)
    try {
      for (const [classroom, student] of [
        [otherClassroom, otherStudent],
        [testClassroom, testStudent],
      ] as const) {
        const saved = await client
          .put(`${API}/attendances/bulk`)
          .loginAs(teacher)
          .json({
            classroom_id: classroom.id,
            start_time: '07:30',
            date: today(),
            records: [{ student_id: student.id, status: 'present' }],
          })
        saved.assertStatus(200)
      }
      const sent: string[] = []
      for (let i = 0; i < 3; i++)
        await processWhatsAppTriggers(async (input, options) => {
          const url = new URL(String(input))
          if (url.pathname === '/api/contacts/check-exists') {
            return Response.json({
              numberExists: true,
              chatId: `${url.searchParams.get('phone')}@c.us`,
            })
          }
          sent.push(
            `${JSON.parse(String(options?.body)).chatId}|${JSON.parse(String(options?.body)).text}`
          )
          return Response.json({ id: 'id-modo-teste' })
        })
      assert.deepEqual(sent, [`5511987650010@c.us|${testStudent.fullName}`])
      assert.deepEqual(
        (await db.from('trigger_executions').orderBy('id')).map((row) => row.classroom_id),
        [testClassroom.id]
      )
    } finally {
      env.set('WHATSAPP_TRIGGERS_ENABLED', previousEnabled ?? false)
      if (previousClassroom === undefined) {
        env.set('WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID', undefined as unknown as number)
        delete process.env.WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID
      } else env.set('WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID', previousClassroom)
    }
  })

  test('personaliza por aluno e responsável e valida as variáveis disponíveis', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    const target = await makeClassroom()
    for (const name of ['Joana Fictícia', 'Pedro Fictício']) {
      const student = await makeStudent(target, name)
      await Guardian.create({
        studentId: student.id,
        fullName: 'Lia Fictícia',
        phone: '(11) 98765-0005',
        isActive: true,
      })
    }
    const rule = {
      event: 'classroom_created',
      action: 'send_whatsapp',
      audience: 'guardians',
      target_classroom_id: target.id,
      message:
        'Olá, {{destinatario}}. {{responsavel}} acompanha {{aluno}}. {{evento}}: {{turma}} em {{data}}.',
      is_active: true,
    }
    for (const message of ['{{situacao_frequencia}}', '{{nome_inexistente}}']) {
      const invalid = await client
        .post(`${API}/triggers`)
        .loginAs(admin)
        .json({ ...rule, message })
      invalid.assertStatus(422)
    }
    const saved = await client.post(`${API}/triggers`).loginAs(admin).json(rule)
    saved.assertStatus(201)
    const invalidAudience = await client
      .put(`${API}/triggers/${saved.body().trigger.id}`)
      .loginAs(admin)
      .json({ ...rule, audience: 'both' })
    invalidAudience.assertStatus(422)
    const classroom = await client
      .post(`${API}/classrooms`)
      .loginAs(admin)
      .json({ name: 'Turma nova', school_year: 2026 })
    classroom.assertStatus(201)

    const texts: string[] = []
    await processWhatsAppTriggers(async (url, options) => {
      if (new URL(String(url)).pathname === '/api/contacts/check-exists') {
        return Response.json({ numberExists: true, chatId: '5511987650005@c.us' })
      }
      const payload = JSON.parse(String(options?.body))
      assert.equal(payload.chatId, '5511987650005@c.us')
      texts.push(payload.text)
      return Response.json({ id: 'id-variavel-teste' })
    })
    const date = today().split('-').reverse().join('/')
    assert.sameMembers(texts, [
      `Olá, Lia Fictícia. Lia Fictícia acompanha Joana Fictícia. Criar turma: Turma nova em ${date}.`,
      `Olá, Lia Fictícia. Lia Fictícia acompanha Pedro Fictício. Criar turma: Turma nova em ${date}.`,
    ])
  })

  test('exige turma destinatária para criação de turma e cancela envios pendentes ao pausar', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    const target = await makeClassroom()
    const rule = {
      event: 'classroom_created',
      action: 'send_whatsapp',
      audience: 'guardians',
      message: 'Uma turma foi criada.',
      is_active: true,
    }
    const invalid = await client.post(`${API}/triggers`).loginAs(admin).json(rule)
    invalid.assertStatus(422)
    const input = { ...rule, target_classroom_id: target.id }
    const created = await client.post(`${API}/triggers`).loginAs(admin).json(input)
    created.assertStatus(201)
    const id = created.body().trigger.id
    const classroom = await client
      .post(`${API}/classrooms`)
      .loginAs(admin)
      .json({ name: 'Turma recém-criada', school_year: 2026 })
    classroom.assertStatus(201)
    assert.include(await db.from('trigger_executions').where('trigger_id', id).first(), {
      classroom_id: target.id,
      status: 'pending',
    })

    const paused = await client
      .put(`${API}/triggers/${id}`)
      .loginAs(admin)
      .json({ ...input, is_active: false })
    paused.assertStatus(200)
    let attempted = false
    await processWhatsAppTriggers(async () => {
      attempted = true
      return Response.json({ numberExists: false })
    })
    assert.isFalse(attempted)
    assert.include(await db.from('trigger_executions').where('trigger_id', id).first(), {
      status: 'cancelled',
    })
  })
})
