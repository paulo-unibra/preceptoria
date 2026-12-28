import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import Geocoder from '#services/geocoder'
import { API, makeClassroom, makeStudent, makeUser } from '#tests/helpers'

interface Place {
  student: number
  uf?: string
  city: string
  neighborhood?: string | null
}

async function locate({ student, uf = 'PE', city, neighborhood = null }: Place) {
  const key = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
  await db.table('student_locations').insert({
    student_id: student,
    uf,
    city,
    city_key: key(city),
    neighborhood,
    neighborhood_key: neighborhood ? key(neighborhood) : null,
  })
}

const reply = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }))

test.group('Mapa: estudantes por estado, cidade e bairro', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.teardown(() => Geocoder.configure({}))

  test('exige autenticação e perfil de administração ou coordenação', async ({ client }) => {
    const preceptor = await makeUser('preceptor')
    ;(await client.get(`${API}/reports/locations`)).assertStatus(401)
    ;(await client.get(`${API}/reports/locations`).loginAs(preceptor)).assertStatus(403)
  })

  test('administração vê contagens agregadas, sem nome nem endereço', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom()
    const ana = await makeStudent(room, 'ANA SIGILOSA')
    const bia = await makeStudent(room)
    const caio = await makeStudent(room)
    const dani = await makeStudent(room)
    const eva = await makeStudent(room)
    await makeStudent(room) // sem ficha de endereço
    await locate({ student: ana.id, city: 'Itapissuma', neighborhood: 'Centro' })
    await locate({ student: bia.id, city: 'Itapissuma', neighborhood: 'Centro' })
    await locate({ student: caio.id, city: 'Itapissuma', neighborhood: null })
    await locate({ student: dani.id, city: 'Recife', neighborhood: 'Boa Viagem' })
    await locate({ student: eva.id, uf: 'SP', city: 'São Paulo' })
    const inactive = await makeStudent(room)
    inactive.isActive = false
    await inactive.save()
    await locate({ student: inactive.id, city: 'Olinda' })

    const response = await client.get(`${API}/reports/locations`).loginAs(admin)
    response.assertStatus(200)
    const body = response.body()
    assert.deepEqual(body.totals, { students: 6, located: 5, without_location: 1 })
    assert.deepEqual(body.states, [
      { uf: 'PE', students: 4 },
      { uf: 'SP', students: 1 },
    ])
    assert.deepEqual(
      body.cities.map((city: any) => [city.uf, city.city, city.city_key, city.students]),
      [
        ['PE', 'Itapissuma', 'ITAPISSUMA', 3],
        ['PE', 'Recife', 'RECIFE', 1],
        ['SP', 'São Paulo', 'SAO PAULO', 1],
      ]
    )
    assert.deepEqual(
      body.neighborhoods.map((item: any) => [item.city_key, item.name, item.students]),
      [
        ['ITAPISSUMA', 'Centro', 2],
        ['RECIFE', 'Boa Viagem', 1],
      ]
    )
    assert.isNull(body.neighborhoods[0].latitude)
    assert.deepEqual(body.geocoding, { enabled: false, pending: 0 })
    assert.notInclude(JSON.stringify(body), 'SIGILOSA')
  })

  test('coordenação só enxerga as turmas vinculadas a ela', async ({ client, assert }) => {
    const mine = await makeClassroom()
    const other = await makeClassroom()
    const coordination = await makeUser('coordenacao', [mine])
    const a = await makeStudent(mine)
    const b = await makeStudent(other)
    await locate({ student: a.id, city: 'Itapissuma', neighborhood: 'Centro' })
    await locate({ student: b.id, city: 'Recife', neighborhood: 'Boa Viagem' })

    const all = await client.get(`${API}/reports/locations`).loginAs(coordination)
    all.assertStatus(200)
    assert.deepEqual(all.body().totals, { students: 1, located: 1, without_location: 0 })
    assert.deepEqual(
      all.body().cities.map((city: any) => city.city),
      ['Itapissuma']
    )

    ;(
      await client
        .get(`${API}/reports/locations`)
        .qs({ classroom_id: mine.id })
        .loginAs(coordination)
    ).assertStatus(200)
    ;(
      await client
        .get(`${API}/reports/locations`)
        .qs({ classroom_id: other.id })
        .loginAs(coordination)
    ).assertStatus(403)
  })

  test('filtra por turma', async ({ client, assert }) => {
    const admin = await makeUser('admin')
    const first = await makeClassroom()
    const second = await makeClassroom()
    await locate({ student: (await makeStudent(first)).id, city: 'Itapissuma' })
    await locate({ student: (await makeStudent(second)).id, city: 'Recife' })
    const response = await client
      .get(`${API}/reports/locations`)
      .qs({ classroom_id: second.id })
      .loginAs(admin)
    assert.deepEqual(
      response.body().cities.map((city: any) => city.city),
      ['Recife']
    )
  })
})

test.group('Mapa: posição aproximada dos bairros', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.teardown(() => Geocoder.configure({}))

  test('geocodifica só "bairro, cidade, UF", guarda no cache e não repete a consulta', async ({
    client,
    assert,
  }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom()
    const ana = await makeStudent(room, 'ANA SIGILOSA')
    await locate({ student: ana.id, city: 'Itapissuma', neighborhood: 'Centro' })
    await locate({
      student: (await makeStudent(room)).id,
      city: 'Itapissuma',
      neighborhood: 'Triunfo',
    })
    const seen: URL[] = []
    Geocoder.configure({
      enabled: true,
      delayMs: 0,
      url: 'https://geocoder.test/search',
      contact: 'ti@escola.test',
      fetcher: (async (input: URL | string, init?: RequestInit) => {
        const url = new URL(String(input))
        seen.push(url)
        assert.include(
          String((init?.headers as Record<string, string>)['User-Agent']),
          'ti@escola.test'
        )
        return url.searchParams.get('q')!.startsWith('Centro')
          ? reply([
              {
                lat: '-7.77',
                lon: '-34.89',
                addresstype: 'suburb',
                address: { 'ISO3166-2-lvl4': 'BR-PE' },
              },
            ])
          : reply([])
      }) as typeof fetch,
    })

    // A primeira consulta ao mapa informa o que falta e dispara a busca em segundo plano.
    const before = await client.get(`${API}/reports/locations`).loginAs(admin)
    assert.deepEqual(before.body().geocoding, { enabled: true, pending: 2 })
    await Geocoder.settled()
    assert.sameMembers(
      seen.map((url) => url.searchParams.get('q')),
      ['Centro, Itapissuma, PE, Brasil', 'Triunfo, Itapissuma, PE, Brasil']
    )
    for (const url of seen) {
      assert.equal(url.searchParams.get('countrycodes'), 'br')
      assert.notInclude(url.toString(), 'SIGILOSA')
    }

    const after = await client.get(`${API}/reports/locations`).loginAs(admin)
    const centro = after.body().neighborhoods.find((item: any) => item.name === 'Centro')
    const triunfo = after.body().neighborhoods.find((item: any) => item.name === 'Triunfo')
    assert.equal(centro.latitude, -7.77)
    assert.equal(centro.longitude, -34.89)
    assert.isNull(triunfo.latitude)
    assert.deepEqual(after.body().geocoding, { enabled: true, pending: 0 })

    await Geocoder.run()
    assert.lengthOf(seen, 2)
  })

  test('descarta resultado de outro estado ou fora do Brasil', async ({ assert }) => {
    const room = await makeClassroom()
    await locate({ student: (await makeStudent(room)).id, city: 'Recife', neighborhood: 'Centro' })
    await locate({
      student: (await makeStudent(room)).id,
      city: 'Recife',
      neighborhood: 'Boa Viagem',
    })
    Geocoder.configure({
      enabled: true,
      delayMs: 0,
      fetcher: (async (input: URL | string) =>
        new URL(String(input)).searchParams.get('q')!.startsWith('Centro')
          ? reply([
              {
                lat: '-23.5',
                lon: '-46.6',
                addresstype: 'suburb',
                address: { 'ISO3166-2-lvl4': 'BR-SP' },
              },
            ])
          : reply([{ lat: '48.85', lon: '2.35' }])) as typeof fetch,
    })
    await Geocoder.run()
    const places = await db.from('geocoded_places')
    assert.lengthOf(places, 2)
    for (const place of places) {
      assert.equal(place.status, 'not_found')
      assert.isNull(place.latitude)
    }
  })

  test('descarta rua, estação e outros lugares que não são área, mesmo no estado certo', async ({
    assert,
  }) => {
    const room = await makeClassroom()
    for (const name of ['Rua', 'Metro', 'Povoado']) {
      await locate({ student: (await makeStudent(room)).id, city: 'Recife', neighborhood: name })
    }
    Geocoder.configure({
      enabled: true,
      delayMs: 0,
      fetcher: (async (input: URL | string) => {
        const q = new URL(String(input)).searchParams.get('q')!
        const addresstype = q.startsWith('Rua')
          ? 'residential'
          : q.startsWith('Metro')
            ? 'railway'
            : 'hamlet'
        return reply([
          { lat: '-8.05', lon: '-34.9', addresstype, address: { 'ISO3166-2-lvl4': 'BR-PE' } },
        ])
      }) as typeof fetch,
    })
    await Geocoder.run()
    const status = Object.fromEntries(
      (await db.from('geocoded_places')).map((place) => [place.neighborhood_key, place.status])
    )
    assert.deepEqual(status, { RUA: 'not_found', METRO: 'not_found', POVOADO: 'found' })
  })

  test('limite de requisições interrompe a rodada sem marcar o bairro como não encontrado', async ({
    assert,
  }) => {
    const room = await makeClassroom()
    await locate({ student: (await makeStudent(room)).id, city: 'Recife', neighborhood: 'Centro' })
    let calls = 0
    Geocoder.configure({
      enabled: true,
      delayMs: 0,
      fetcher: (async () => {
        calls++
        return reply({}, 429)
      }) as typeof fetch,
    })
    assert.deepEqual(await Geocoder.run(), { resolved: 0, stopped: true })
    assert.equal(calls, 1)
    assert.lengthOf(await db.from('geocoded_places'), 0)
  })

  test('bairro não encontrado volta a ser tentado depois de 30 dias', async ({ assert }) => {
    assert.isTrue(Geocoder.needsLookup(null, null))
    assert.isFalse(Geocoder.needsLookup('found', '2020-01-01 00:00:00'))
    assert.isFalse(Geocoder.needsLookup('not_found', new Date()))
    assert.isTrue(Geocoder.needsLookup('not_found', '2020-01-01 00:00:00'))
  })

  test('desligado, nada é consultado', async ({ client, assert }) => {
    const admin = await makeUser('admin')
    const room = await makeClassroom()
    await locate({ student: (await makeStudent(room)).id, city: 'Recife', neighborhood: 'Centro' })
    let calls = 0
    Geocoder.configure({
      enabled: false,
      fetcher: (async () => {
        calls++
        return reply([])
      }) as typeof fetch,
    })
    const response = await client.get(`${API}/reports/locations`).loginAs(admin)
    assert.deepEqual(response.body().geocoding, { enabled: false, pending: 0 })
    assert.equal(calls, 0)
  })
})
