import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, Field, Select, SwitchRow } from '@/components/ui/kit';
import { api } from '@/lib/api';
import type { Trigger, TriggerAudience, TriggerAudienceOption, TriggerEvent, TriggerInput, TriggerVariable } from '@/lib/types';
import { useWork } from '@/lib/work-context';

const actionLabel = 'Enviar mensagem no WhatsApp';
export function TriggerForm({ trigger, events, audiences, variables, onCancel, onSaved }: {
  trigger?: Trigger;
  events: TriggerEvent[];
  audiences: TriggerAudienceOption[];
  variables: TriggerVariable[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { classrooms } = useWork();
  const [event, setEvent] = useState(trigger?.event ?? '');
  const [action, setAction] = useState(trigger?.action ?? null);
  const [audience, setAudience] = useState<TriggerAudience | null>(trigger?.audience ?? null);
  const [classroomId, setClassroomId] = useState(trigger?.target_classroom_id ?? null);
  const [message, setMessage] = useState(trigger?.message ?? '');
  const [active, setActive] = useState(trigger?.is_active ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const selection = events.find((item) => item.id === event);
  const chooseClassroom = selection?.scope === 'selected_classroom';
  const availableVariables = variables.filter((variable) =>
    (!variable.event || variable.event === event) && (!variable.audience || variable.audience === audience)
  );
  const classroomOptions = classrooms.map((item) => ({ id: item.id, label: `${item.name} · ${item.school_year}` }));
  if (trigger?.target_classroom_id && !classroomOptions.some((item) => item.id === trigger.target_classroom_id)) {
    classroomOptions.push({ id: trigger.target_classroom_id, label: `Turma ${trigger.target_classroom_id} (inativa)` });
  }

  async function save() {
    if (saving || !event || !action || !audience || !message.trim() || (chooseClassroom && !classroomId)) return;
    const body: TriggerInput = {
      event, action, audience, message: message.trim(),
      target_classroom_id: chooseClassroom ? classroomId : null,
      is_active: active,
    };
    setSaving(true);
    setError('');
    try {
      await api(trigger ? `/triggers/${trigger.id}` : '/triggers', { method: trigger ? 'PUT' : 'POST', body });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o gatilho.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{trigger ? 'Editar gatilho' : 'Novo gatilho'}</ThemedText>
      <Select label="Evento" value={selection?.label ?? null} options={events.map((item) => item.label)}
        disabled={saving} onChange={(label) => setEvent(events.find((item) => item.label === label)?.id ?? '')} />
      {chooseClassroom ? (
        <Select label="Turma destinatária" value={classroomOptions.find((item) => item.id === classroomId)?.label ?? null}
          options={classroomOptions.map((item) => item.label)} disabled={saving}
          onChange={(label) => setClassroomId(classroomOptions.find((item) => item.label === label)?.id ?? null)} />
      ) : null}
      <Select label="Ação" value={action ? actionLabel : null} options={[actionLabel]} disabled={saving}
        onChange={(label) => setAction(label ? 'send_whatsapp' : null)} />
      {action ? (
        <>
          <Select label="Notificar" value={audiences.find((item) => item.id === audience)?.label ?? null} options={audiences.map((item) => item.label)}
            disabled={saving} onChange={(label) => setAudience(audiences.find((item) => item.label === label)?.id ?? null)} />
          <Field label="Mensagem" multiline maxLength={4096} value={message} editable={!saving} onChangeText={setMessage} />
          <ThemedText type="smallBold">Inserir variável</ThemedText>
          <ChipRow>
            {availableVariables.map((variable) => {
              const token = `{{${variable.id}}}`;
              const next = message + (message && !/\s$/.test(message) ? ' ' : '') + token;
              return <Chip key={variable.id} label={variable.label} small disabled={saving || next.length > 4096} onPress={() => setMessage(next)} />;
            })}
          </ChipRow>
        </>
      ) : null}
      <SwitchRow label="Ativar gatilho" value={active} onValueChange={setActive} disabled={saving} />
      {error ? <ThemedText type="small" accessibilityRole="alert">{error}</ThemedText> : null}
      <Button label="Salvar gatilho" loading={saving} disabled={!event || !action || !audience || !message.trim() || (chooseClassroom && !classroomId)} onPress={() => void save()} />
      <Button label="Cancelar" variant="ghost" disabled={saving} onPress={onCancel} />
    </Card>
  );
}
