import { Redirect } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Empty, ErrorView, Loading, Screen, SectionTitle } from '@/components/ui/kit';
import { TriggerForm } from '@/features/triggers/trigger-form';
import { useAsync } from '@/hooks/use-async';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Trigger, TriggerList } from '@/lib/types';

export default function TriggersScreen() {
  const { user } = useAuth();
  return user?.role === 'admin' ? <Triggers /> : <Redirect href="/mais" />;
}

function Triggers() {
  const list = useAsync(() => api<TriggerList>('/triggers'), []);
  const [editing, setEditing] = useState<Trigger | 'new' | null>(null);
  const data = list.data;

  return (
    <Screen edges={['bottom']} refreshing={list.refreshing} onRefresh={list.reload}>
      {list.loading ? <Loading /> : null}
      {list.error ? <ErrorView error={list.error} onRetry={list.reload} /> : null}
      {data ? (
        <>
          {!data.sending_enabled ? <Badge label="Envio de WhatsApp desativado no servidor" tone="warning" /> : null}
          {editing ? (
            <TriggerForm
              key={editing === 'new' ? 'new' : editing.id}
              trigger={editing === 'new' ? undefined : editing}
              events={data.events}
              audiences={data.audiences}
              variables={data.variables}
              onCancel={() => setEditing(null)}
              onSaved={() => { setEditing(null); void list.reload(); }}
            />
          ) : <Button label="Novo gatilho" onPress={() => setEditing('new')} />}

          <SectionTitle>Gatilhos cadastrados</SectionTitle>
          {!data.data.length ? <Empty title="Nenhum gatilho cadastrado" /> : null}
          {data.data.map((trigger) => (
            <Card key={trigger.id}>
              <ThemedText type="smallBold">{data.events.find((event) => event.id === trigger.event)?.label ?? trigger.event}</ThemedText>
              <Badge label={trigger.is_active ? 'Ativo' : 'Pausado'} tone={trigger.is_active ? 'positive' : 'neutral'} />
              <ThemedText type="small" themeColor="textSecondary">WhatsApp · {data.audiences.find((item) => item.id === trigger.audience)?.label}</ThemedText>
              <ThemedText type="small" numberOfLines={3}>{trigger.message}</ThemedText>
              <Button label="Editar gatilho" small variant="secondary" onPress={() => setEditing(trigger)} />
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
