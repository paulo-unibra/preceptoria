import { createHmac } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import env from '#start/env'
import {
  attendanceWhatsAppTestConfig,
  sendNextAttendanceWhatsAppTest,
} from '#services/attendance_whatsapp_test'
import { API, makeClassroom, makeStudent, makeUser, today } from '#tests/helpers'

const TEST_RECIPIENT = '15555550123'
const WEBHOOK = '/webhooks/whatsapp'
const APP_SECRET = 'app-secret-ficticio'
const VERIFY_TOKEN = 'verify-token-ficticio'
const MESSAGE_ID = 'wamid.mensagem-ficticia'

test.group('WhatsApp de teste para presença', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    const previous = env.get('WHATSAPP_ATTENDANCE_TEST_ENABLED')
    const previousId = env.get('WHATSAPP_PHONE_NUMBER_ID')
    const previousToken = env.get('WHATSAPP_ACCESS_TOKEN')
    const previousTemplate = env.get('WHATSAPP_ATTENDANCE_TEMPLATE')
    const previousLanguage = env.get('WHATSAPP_ATTENDANCE_TEMPLATE_LANGUAGE')
    const previousRecipient = env.get('WHATSAPP_TEST_RECIPIENT')
    const previousSecret = env.get('WHATSAPP_APP_SECRET')
    const previousVerifyToken = env.get('WHATSAPP_WEBHOOK_VERIFY_TOKEN')
    const previousClassroom = env.get('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID')
    const previousProvider = env.get('WHATSAPP_ATTENDANCE_TEST_PROVIDER')
    const previousWahaUrl = env.get('WHATSAPP_WAHA_URL')
    const previousWahaKey = env.get('WHATSAPP_WAHA_API_KEY')
    const previousWahaSession = env.get('WHATSAPP_WAHA_SESSION')
    env.set('WHATSAPP_ATTENDANCE_TEST_ENABLED', true)
    env.set('WHATSAPP_ATTENDANCE_TEST_PROVIDER', 'meta')
    env.set('WHATSAPP_PHONE_NUMBER_ID', '12345')
    env.set('WHATSAPP_ACCESS_TOKEN', 'token-ficticio')
    env.set('WHATSAPP_ATTENDANCE_TEMPLATE', 'hello_world')
    env.set('WHATSAPP_ATTENDANCE_TEMPLATE_LANGUAGE', 'en_US')
    env.set('WHATSAPP_TEST_RECIPIENT', TEST_RECIPIENT)
    env.set('WHATSAPP_APP_SECRET', APP_SECRET)
    env.set('WHATSAPP_WEBHOOK_VERIFY_TOKEN', VERIFY_TOKEN)
    env.set('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID', undefined)
    delete process.env.WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID
    return () => {
      env.set('WHATSAPP_ATTENDANCE_TEST_ENABLED', previous ?? false)
      env.set('WHATSAPP_PHONE_NUMBER_ID', previousId ?? '')
      env.set('WHATSAPP_ACCESS_TOKEN', previousToken ?? '')
      env.set('WHATSAPP_ATTENDANCE_TEMPLATE', previousTemplate ?? '')
      env.set('WHATSAPP_ATTENDANCE_TEMPLATE_LANGUAGE', previousLanguage ?? '')
      env.set('WHATSAPP_TEST_RECIPIENT', previousRecipient ?? '')
      env.set('WHATSAPP_APP_SECRET', previousSecret ?? '')
      env.set('WHATSAPP_WEBHOOK_VERIFY_TOKEN', previousVerifyToken ?? '')
      env.set('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID', previousClassroom)
      if (previousClassroom === undefined) delete process.env.WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID
      env.set('WHATSAPP_ATTENDANCE_TEST_PROVIDER', previousProvider)
      if (previousProvider === undefined) delete process.env.WHATSAPP_ATTENDANCE_TEST_PROVIDER
      env.set('WHATSAPP_WAHA_URL', previousWahaUrl ?? '')
      env.set('WHATSAPP_WAHA_API_KEY', previousWahaKey ?? '')
      env.set('WHATSAPP_WAHA_SESSION', previousWahaSession ?? '')
    }
  })

  test('WAHA usa somente a turma de teste e os registros enfileirados para esse provedor', async ({
    client,
    assert,
  }) => {
    const allowed = await makeClassroom('Turma de teste WAHA')
    const other = await makeClassroom('Outra turma')
    const user = await makeUser('preceptor', [allowed, other])
    const savePresence = async (classroom: typeof allowed) => {
      const student = await makeStudent(classroom)
      const response = await client
        .put(`${API}/attendances/bulk`)
        .loginAs(user)
        .json({
          classroom_id: classroom.id,
          start_time: '07:30',
          date: today(),
          records: [{ student_id: student.id, status: 'present' }],
        })
      response.assertStatus(200)
    }

    await savePresence(allowed)

    env.set('WHATSAPP_ATTENDANCE_TEST_PROVIDER', 'waha')
    env.set('WHATSAPP_WAHA_URL', 'http://127.0.0.1:3000')
    env.set('WHATSAPP_WAHA_API_KEY', '')
    assert.isNull(attendanceWhatsAppTestConfig())
    env.set('WHATSAPP_WAHA_API_KEY', 'chave-waha-ficticia')
    assert.isNull(attendanceWhatsAppTestConfig())
    env.set('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID', allowed.id)
    env.set('WHATSAPP_WAHA_SESSION', '')
    const defaultConfig = attendanceWhatsAppTestConfig()
    assert.equal(defaultConfig?.provider === 'waha' ? defaultConfig.session : null, 'default')
    env.set('WHATSAPP_WAHA_SESSION', 'session_teste')
    env.set('WHATSAPP_PHONE_NUMBER_ID', '')
    env.set('WHATSAPP_ACCESS_TOKEN', '')
    await savePresence(other)
    await savePresence(allowed)

    const requests: string[] = []
    const chatId = '123456789000001@lid'
    const messageId = 'true_123456789000001@lid_a123'
    const fakeFetch: typeof fetch = async (url, init) => {
      requests.push(String(url))
      const headers = new Headers(init?.headers)
      assert.equal(headers.get('X-Api-Key'), 'chave-waha-ficticia')
      assert.isNull(headers.get('Authorization'))
      if (new URL(String(url)).pathname === '/api/contacts/check-exists') {
        assert.isUndefined(init?.body)
        return Response.json({ numberExists: true, chatId })
      }
      assert.equal(init?.method, 'POST')
      assert.deepEqual(JSON.parse(String(init?.body)), {
        session: 'session_teste',
        chatId,
        text: 'Preceptoria: teste de aviso de presença.',
      })
      return Response.json({ id: { _serialized: messageId } }, { status: 201 })
    }
    await sendNextAttendanceWhatsAppTest(fakeFetch)
    await sendNextAttendanceWhatsAppTest(fakeFetch)
    assert.deepEqual(requests, [
      `http://127.0.0.1:3000/api/contacts/check-exists?phone=${TEST_RECIPIENT}&session=session_teste`,
      'http://127.0.0.1:3000/api/sendText',
    ])

    const records = await db.from('attendance_whatsapp_tests').orderBy('attendance_id')
    assert.lengthOf(records, 2)
    assert.equal(records[0].provider, 'meta')
    assert.equal(records[0].status, 'pending')
    assert.equal(records[1].provider, 'waha')
    assert.equal(records[1].status, 'accepted')
    assert.equal(records[1].waha_message_id, messageId)
    assert.isNull(records[1].meta_message_id)
    assert.isNull(records[1].callback_key)
    assert.isNull(records[1].delivery_status)

    await savePresence(allowed)
    let attempts = 0
    await sendNextAttendanceWhatsAppTest(async (url) => {
      attempts++
      assert.include(String(url), '/api/contacts/check-exists')
      return Response.json({ numberExists: false })
    })
    const unresolved = await db
      .from('attendance_whatsapp_tests')
      .orderBy('attendance_id', 'desc')
      .first()
    assert.equal(attempts, 1)
    assert.equal(unresolved.status, 'failed')
    assert.isNull(unresolved.waha_message_id)
  })

  test('enfileira somente a mudança para presente e envia um único teste ao destinatário fixo', async ({
    client,
    assert,
  }) => {
    const classroom = await makeClassroom()
    const user = await makeUser('preceptor', [classroom])
    const student = await makeStudent(classroom)
    const save = (status: 'present' | 'absent' | 'late') =>
      client
        .put(`${API}/attendances/bulk`)
        .loginAs(user)
        .json({
          classroom_id: classroom.id,
          start_time: '07:30',
          date: today(),
          records: [{ student_id: student.id, status }],
        })

    ;(await save('absent')).assertStatus(200)
    ;(await save('late')).assertStatus(200)
    assert.isEmpty(await db.from('attendance_whatsapp_tests'))
    ;(await save('present')).assertStatus(200)
    ;(await save('present')).assertStatus(200)
    ;(await save('absent')).assertStatus(200)
    ;(await save('present')).assertStatus(200)
    assert.lengthOf(await db.from('attendance_whatsapp_tests').where('status', 'pending'), 1)

    const requests: { url: string; body: unknown }[] = []
    const fakeFetch: typeof fetch = async (url, init) => {
      requests.push({ url: String(url), body: JSON.parse(String(init?.body)) })
      return Response.json({ messages: [{ id: MESSAGE_ID }] })
    }
    await Promise.all([
      sendNextAttendanceWhatsAppTest(fakeFetch),
      sendNextAttendanceWhatsAppTest(fakeFetch),
    ])
    await sendNextAttendanceWhatsAppTest(fakeFetch)

    const stored = await db.from('attendance_whatsapp_tests').first()
    assert.deepEqual(requests, [
      {
        url: 'https://graph.facebook.com/v25.0/12345/messages',
        body: {
          messaging_product: 'whatsapp',
          to: TEST_RECIPIENT,
          type: 'template',
          biz_opaque_callback_data: stored.callback_key,
          template: { name: 'hello_world', language: { code: 'en_US' } },
        },
      },
    ])
    assert.equal(stored.status, 'accepted')
    assert.equal(stored.meta_message_id, MESSAGE_ID)
  })

  test('verifica o callback e recebe apenas eventos válidos de entrega sem regredir o status', async ({
    client,
    assert,
  }) => {
    const challenge = await client.get(WEBHOOK).qs({
      'hub.mode': 'subscribe',
      'hub.challenge': '12345',
      'hub.verify_token': VERIFY_TOKEN,
    })
    challenge.assertStatus(200)
    assert.equal(challenge.text(), '12345')
    ;(
      await client
        .get(WEBHOOK)
        .qs({ 'hub.mode': 'subscribe', 'hub.challenge': '12345', 'hub.verify_token': 'errado' })
    ).assertStatus(403)

    const classroom = await makeClassroom()
    const user = await makeUser('preceptor', [classroom])
    const student = await makeStudent(classroom)
    const response = await client
      .put(`${API}/attendances/bulk`)
      .loginAs(user)
      .json({
        classroom_id: classroom.id,
        start_time: '07:30',
        date: today(),
        records: [{ student_id: student.id, status: 'present' }],
      })
    response.assertStatus(200)
    const row = () => db.from('attendance_whatsapp_tests').first()
    const callback = (status: string, callbackKey: string, signatureValid = true) => {
      const body = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: '12345' },
                  statuses: [
                    {
                      id: MESSAGE_ID,
                      status,
                      biz_opaque_callback_data: callbackKey,
                      errors: [{ code: 131026 }],
                    },
                  ],
                },
              },
            ],
          },
        ],
      }
      const signature = createHmac('sha256', signatureValid ? APP_SECRET : 'errado')
        .update(JSON.stringify(body))
        .digest('hex')
      return client.post(WEBHOOK).header('x-hub-signature-256', `sha256=${signature}`).json(body)
    }

    await sendNextAttendanceWhatsAppTest(async () => {
      const { callback_key: key } = await row()
      ;(await callback('delivered', key, false)).assertStatus(403)
      assert.isNull((await row()).delivery_status)
      ;(await callback('failed', key)).assertStatus(200)
      assert.equal((await row()).delivery_error_code, 131026)
      return Response.json({ messages: [{ id: MESSAGE_ID }] })
    })
    const { callback_key: key } = await row()
    ;(await callback('delivered', key)).assertStatus(200)
    ;(await callback('sent', key)).assertStatus(200)
    assert.equal((await row()).delivery_status, 'delivered')
    assert.isNull((await row()).delivery_error_code)
  })

  test('registra o teste após leitura NFC e evita novo envio se o resultado for incerto', async ({
    client,
    assert,
  }) => {
    const classroom = await makeClassroom()
    const user = await makeUser('preceptor', [classroom])
    const student = await makeStudent(classroom)
    const prepared = await client
      .post(`${API}/students/${student.id}/nfc-card/prepare`)
      .loginAs(user)
    prepared.assertStatus(200)
    const { token } = prepared.body()
    ;(
      await client
        .post(`${API}/students/${student.id}/nfc-card/activate`)
        .loginAs(user)
        .json({ token })
    ).assertStatus(200)
    const scan = () =>
      client.post(`${API}/attendances/nfc`).loginAs(user).json({
        token,
        classroom_id: classroom.id,
        date: today(),
        start_time: '07:30',
        // A leitura sem hora usa o relógio de Brasília; fixar evita depender do horário do teste.
        arrival_time: '07:30',
      })
    ;(await scan()).assertStatus(200)
    ;(await scan()).assertStatus(200)

    let requests = 0
    const fakeFetch: typeof fetch = async () => {
      requests++
      throw new Error('conexão interrompida')
    }
    await sendNextAttendanceWhatsAppTest(fakeFetch)
    await sendNextAttendanceWhatsAppTest(fakeFetch)
    assert.equal(requests, 1)
    assert.lengthOf(await db.from('attendance_whatsapp_tests').where('status', 'unknown'), 1)
  })

  test('mantém o disparo desativado por configuração', async ({ client, assert }) => {
    env.set('WHATSAPP_ATTENDANCE_TEST_ENABLED', false)
    const classroom = await makeClassroom()
    const user = await makeUser('preceptor', [classroom])
    const student = await makeStudent(classroom)
    const response = await client
      .put(`${API}/attendances/bulk`)
      .loginAs(user)
      .json({
        classroom_id: classroom.id,
        start_time: '07:30',
        date: today(),
        records: [{ student_id: student.id, status: 'present' }],
      })
    response.assertStatus(200)
    assert.isEmpty(await db.from('attendance_whatsapp_tests'))
  })

  test('limita o disparo à turma configurada', async ({ client, assert }) => {
    const allowed = await makeClassroom('Turma de teste')
    const other = await makeClassroom('Outra turma')
    const teacher = await makeUser('preceptor', [allowed, other])
    env.set('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID', allowed.id)

    for (const classroom of [other, allowed]) {
      const student = await makeStudent(classroom)
      const response = await client
        .put(`${API}/attendances/bulk`)
        .loginAs(teacher)
        .json({
          classroom_id: classroom.id,
          start_time: '07:30',
          date: today(),
          records: [{ student_id: student.id, status: 'present' }],
        })
      response.assertStatus(200)
    }

    const queue = await db
      .from('attendance_whatsapp_tests as w')
      .join('attendances as a', 'a.id', 'w.attendance_id')
      .select('a.classroom_id')
    assert.deepEqual(queue, [{ classroom_id: allowed.id }])
  })
})
