/** Texto sem acentos, em maiúsculas e com espaços normalizados, para comparar nomes. */
export const normalizeText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Identidade de uma turma: "9º ANO A", "9° A" e "9a" são a mesma turma. A importação das fichas e o
 * cadastro manual usam esta mesma regra para não criar turmas equivalentes em duplicidade.
 */
export function classroomKey(name: string) {
  return normalizeText(name)
    .replace(/[º°ª]/g, '')
    .replace(/\b(ANO|SERIE)\b/g, '')
    .replace(/[^A-Z0-9]/g, '')
}
