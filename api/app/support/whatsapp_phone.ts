import type { ImportedProfile } from '../types/student_import.js'

export function whatsappPhone(value: unknown) {
  if (typeof value !== 'string' || !/^\+?[\d ().-]+$/.test(value.trim())) return null
  const digits = value.replace(/\D/g, '')
  const explicitCountry = value.trim().startsWith('+') || digits.startsWith('00')
  if (!explicitCountry && digits.length < 10) return null
  const international = digits.startsWith('00')
    ? digits.slice(2)
    : !explicitCountry && digits.length <= 11
      ? `55${digits}`
      : digits
  return /^[1-9]\d{7,14}$/.test(international) ? international : null
}

export function importedWhatsAppPhone(profile: ImportedProfile) {
  const contact = profile.sections.find((section) => section.key === 'contact')
  return whatsappPhone(contact?.fields.find((field) => field.key === 'celular')?.value)
}
