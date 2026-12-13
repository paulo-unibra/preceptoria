import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Field } from '@/components/ui/kit';
import { api } from '@/lib/api';
import type { Student } from '@/lib/types';

export function StudentWhatsApp({ student, reload }: { student: Student; reload: () => Promise<void> }) {
  const [value, setValue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (value === null || saving) return;
    setSaving(true);
    setError('');
    try {
      await api(`/students/${student.id}`, { method: 'PATCH', body: { whatsapp_phone: value.trim() || null } });
      await reload();
      setValue(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o telefone.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      {value === null ? (
        <>
          <ThemedText type="smallBold">WhatsApp do aluno</ThemedText>
          <ThemedText type="small">{student.whatsapp_phone ?? 'Telefone não informado'}</ThemedText>
          <Button label="Editar telefone" variant="secondary" small onPress={() => { setError(''); setValue(student.whatsapp_phone ?? ''); }} />
        </>
      ) : (
        <>
          <Field label="WhatsApp do aluno" value={value} error={error} keyboardType="phone-pad" maxLength={30} editable={!saving} onChangeText={setValue} />
          <Button label="Salvar telefone" small loading={saving} onPress={() => void save()} />
          <Button label="Cancelar" variant="ghost" small disabled={saving} onPress={() => setValue(null)} />
        </>
      )}
    </Card>
  );
}
