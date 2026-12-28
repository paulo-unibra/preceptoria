import { test } from '@japa/runner'
import { importedLocation, placeKey, placeLabel } from '#support/student_location'
import type { ImportedProfile } from '../../app/types/student_import.js'

function profile(address: Record<string, string | null> | null): ImportedProfile {
  return {
    version: 1,
    school_year: 2026,
    school_name: null,
    source: { filename: 'x.pdf', pages: [1], text: [] },
    warnings: [],
    sections: address
      ? [
          {
            key: 'address',
            title: 'Endereço do estudante',
            fields: Object.entries(address).map(([key, value]) => ({
              key,
              label: key.toUpperCase(),
              value,
              raw_value: value,
            })),
          },
        ]
      : [],
  }
}

test.group('Localização da ficha importada', () => {
  test('placeKey ignora acentos, caixa, pontuação e espaços repetidos', ({ assert }) => {
    assert.equal(placeKey("  Santa Bárbara d'Oeste "), 'SANTA BARBARA D OESTE')
    assert.equal(placeKey('Itamaracá'), placeKey('ITAMARACA'))
    assert.equal(placeKey('São  Paulo'), 'SAO PAULO')
  })

  test('placeLabel mantém as preposições em minúscula', ({ assert }) => {
    assert.equal(placeLabel('PONTA DE PEDRAS'), 'Ponta de Pedras')
    assert.equal(placeLabel('  são josé  dos campos'), 'São José dos Campos')
    assert.equal(placeLabel('DE LOURDES'), 'De Lourdes')
  })

  test('extrai somente cidade, UF e bairro', ({ assert }) => {
    const location = importedLocation(
      profile({
        logradouro: 'RUA SECRETA',
        numero: '123',
        bairro: 'CENTRO',
        cidade: 'ITAPISSUMA',
        uf: 'pe',
        complemento: 'CASA 2',
      })
    )
    assert.deepEqual(location, {
      uf: 'PE',
      city: 'Itapissuma',
      cityKey: 'ITAPISSUMA',
      neighborhood: 'Centro',
      neighborhoodKey: 'CENTRO',
    })
    assert.notInclude(JSON.stringify(location), 'SECRETA')
  })

  test('bairro ausente ou "não informado" fica nulo, mas a cidade continua válida', ({
    assert,
  }) => {
    for (const bairro of [null, '', 'NÃO INFORMADO', 'NI', 'SEM BAIRRO']) {
      const location = importedLocation(profile({ bairro, cidade: 'RECIFE', uf: 'PE' }))
      assert.equal(location?.city, 'Recife')
      assert.isNull(location?.neighborhood)
      assert.isNull(location?.neighborhoodKey)
    }
  })

  test('sem seção, UF inválida ou cidade não informada não geram localização', ({ assert }) => {
    assert.isNull(importedLocation(profile(null)))
    assert.isNull(importedLocation(profile({ cidade: 'RECIFE', uf: 'XX' })))
    assert.isNull(importedLocation(profile({ cidade: 'RECIFE', uf: null })))
    assert.isNull(importedLocation(profile({ cidade: 'NAO INFORMADO', uf: 'PE' })))
  })
})
