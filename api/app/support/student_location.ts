import type { ImportedProfile } from '../types/student_import.js'

export const BRAZIL_UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const

/**
 * Chave de comparação de um lugar: sem acentos, maiúscula e só letras e números separados por
 * espaço. O dashboard usa a mesma regra para casar o nome da cidade com a malha do IBGE.
 */
export function placeKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

const LOWERCASE_WORDS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E'])
const NOT_INFORMED = new Set([
  '',
  'NI',
  'N I',
  'NAO INFORMADO',
  'NAO INFORMADA',
  'SEM INFORMACAO',
  'NAO TEM',
  'SEM BAIRRO',
  'NAO SE APLICA',
  '0',
])

/** Nome para exibição ("PONTA DE PEDRAS" → "Ponta de Pedras"). */
export function placeLabel(value: string) {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('pt-BR')
    .split(' ')
    .map((word, index) =>
      index > 0 && LOWERCASE_WORDS.has(placeKey(word))
        ? word
        : word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1)
    )
    .join(' ')
}

export interface StudentLocation {
  uf: string
  city: string
  cityKey: string
  neighborhood: string | null
  neighborhoodKey: string | null
}

function field(profile: ImportedProfile, key: string) {
  const section = profile.sections.find((item) => item.key === 'address')
  const value = section?.fields.find((item) => item.key === key)?.value
  return typeof value === 'string' ? value.trim() : ''
}

function informed(value: string) {
  return !NOT_INFORMED.has(placeKey(value))
}

/**
 * Cidade, UF e bairro da ficha importada. Só esses três campos saem da ficha: rua, número e
 * complemento nunca são copiados para a tabela usada no mapa.
 */
export function importedLocation(profile: ImportedProfile): StudentLocation | null {
  const uf = field(profile, 'uf').toUpperCase()
  const city = field(profile, 'cidade')
  if (!(BRAZIL_UFS as readonly string[]).includes(uf) || !informed(city)) return null
  const neighborhood = field(profile, 'bairro')
  return {
    uf,
    city: placeLabel(city),
    cityKey: placeKey(city),
    neighborhood: informed(neighborhood) ? placeLabel(neighborhood) : null,
    neighborhoodKey: informed(neighborhood) ? placeKey(neighborhood) : null,
  }
}
