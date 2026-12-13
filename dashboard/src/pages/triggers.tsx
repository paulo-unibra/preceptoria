import { useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Classroom, Trigger, TriggerAudience, TriggerAudienceOption, TriggerEvent, TriggerInput, TriggerList, TriggerVariable } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Loading } from "@/components/feedback";
import { PanelHeading } from "@/components/page-heading";

const control = "w-full rounded-xl border border-input bg-background/75 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export default function Triggers() {
  const { user } = useAuth();
  return user?.role === "admin" ? <AdminTriggers /> : <Navigate to="/" replace />;
}

function AdminTriggers() {
  const [editing, setEditing] = useState<Trigger | "new" | null>(null);
  const list = useQuery({
    queryKey: ["triggers"],
    queryFn: ({ signal }) => api<TriggerList>("/triggers", { signal }),
  });
  const classrooms = useQuery({
    queryKey: ["classrooms"],
    queryFn: ({ signal }) => api<{ data: Classroom[] }>("/classrooms", { query: { is_active: true }, signal }),
  });
  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  const { events, audiences, variables, data: triggers, sending_enabled: sending } = list.data;
  const classes = classrooms.data?.data ?? [];

  return (
    <div className="space-y-5">
      <Card className="glass gap-4 p-5 sm:p-6">
        <PanelHeading
          title="Gatilhos"
          description="Configure mensagens automáticas de WhatsApp para as atividades da escola."
          action={<Button disabled={editing !== null} onClick={() => setEditing("new")}><Plus /> Novo gatilho</Button>}
        />
        {!sending && <p role="status" className="text-sm text-muted-foreground">O envio de WhatsApp está desativado no servidor.</p>}
        {editing !== null && <TriggerEditor key={editing === "new" ? "new" : editing.id}
          trigger={editing === "new" ? undefined : editing} events={events} audiences={audiences} variables={variables} classrooms={classes}
          onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void list.refetch(); }} />}
      </Card>
      <Card className="glass gap-4 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Gatilhos cadastrados</h2>
        {triggers.length === 0 ? <EmptyState title="Nenhum gatilho cadastrado" /> : (
          <ul className="divide-y divide-border">
            {triggers.map((trigger) => {
              const classroom = classes.find((item) => item.id === trigger.target_classroom_id);
              return (
              <li key={trigger.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">{events.find((event) => event.id === trigger.event)?.label ?? trigger.event}</h3>
                    <Badge variant={trigger.is_active ? "default" : "secondary"}>{trigger.is_active ? "Ativo" : "Pausado"}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">WhatsApp · {audiences.find((item) => item.id === trigger.audience)?.label}
                    {classroom && <> · {classroom.name}</>}
                  </p>
                  <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm">{trigger.message}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setEditing(trigger)}>Editar</Button>
              </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function TriggerEditor({ trigger, events, audiences, variables, classrooms, onCancel, onSaved }: {
  trigger?: Trigger;
  events: TriggerEvent[];
  audiences: TriggerAudienceOption[];
  variables: TriggerVariable[];
  classrooms: Classroom[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [event, setEvent] = useState(trigger?.event ?? "");
  const [action, setAction] = useState<TriggerInput["action"] | "">(trigger?.action ?? "");
  const [audience, setAudience] = useState<TriggerAudience | "">(trigger?.audience ?? "");
  const [classroomId, setClassroomId] = useState(trigger?.target_classroom_id ?? 0);
  const [message, setMessage] = useState(trigger?.message ?? "");
  const [active, setActive] = useState(trigger?.is_active ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const messageField = useRef<HTMLTextAreaElement>(null);
  const chooseClassroom = events.find((item) => item.id === event)?.scope === "selected_classroom";
  const availableVariables = variables.filter((variable) =>
    (!variable.event || variable.event === event) && (!variable.audience || variable.audience === audience)
  );

  function insertVariable(id: string) {
    const field = messageField.current;
    if (!field) return;
    const token = `{{${id}}}`;
    const start = field.selectionStart;
    const next = message.slice(0, start) + token + message.slice(field.selectionEnd);
    if (next.length > 4096) return;
    setMessage(next);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function save(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    if (saving || !event || !action || !audience || !message.trim() || (chooseClassroom && !classroomId)) return;
    const body: TriggerInput = {
      event, action, audience, message: message.trim(),
      target_classroom_id: chooseClassroom ? classroomId : null, is_active: active,
    };
    setSaving(true);
    setError("");
    try {
      await api(trigger ? `/triggers/${trigger.id}` : "/triggers", { method: trigger ? "PUT" : "POST", body });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o gatilho.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(form) => void save(form)} className="border-t border-border pt-4">
      <h2 className="mb-4 font-semibold">{trigger ? "Editar gatilho" : "Novo gatilho"}</h2>
      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">
          <span>Evento</span>
          <select required value={event} onChange={(e) => setEvent(e.target.value)} className={control}>
            <option value="">Selecione o evento</option>
            {events.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Ação</span>
          <select required value={action} onChange={(e) => setAction(e.target.value ? "send_whatsapp" : "")} className={control}>
            <option value="">Selecione a ação</option>
            <option value="send_whatsapp">Enviar mensagem no WhatsApp</option>
          </select>
        </label>
        {chooseClassroom && (
          <label className="space-y-1 text-sm font-medium">
            <span>Turma destinatária</span>
            <select required value={classroomId || ""} onChange={(e) => setClassroomId(Number(e.target.value))} className={control}>
              <option value="">Selecione a turma</option>
              {trigger?.target_classroom_id && !classrooms.some((item) => item.id === trigger.target_classroom_id) && (
                <option value={trigger.target_classroom_id}>Turma {trigger.target_classroom_id} (inativa)</option>
              )}
              {classrooms.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.school_year}</option>)}
            </select>
          </label>
        )}
        {action && (
          <>
            <label className="space-y-1 text-sm font-medium">
              <span>Notificar</span>
              <select required value={audience} onChange={(e) => setAudience(e.target.value as TriggerAudience | "")} className={control}>
                <option value="">Selecione os destinatários</option>
                {audiences.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium sm:col-span-2">
              <span>Mensagem</span>
              <textarea ref={messageField} required rows={4} maxLength={4096} value={message} onChange={(e) => setMessage(e.target.value)} className={control} />
            </label>
            <div className="space-y-2 sm:col-span-2">
              <p className="text-sm font-medium">Inserir variável</p>
              <div className="flex flex-wrap gap-2">
                {availableVariables.map((variable) => (
                  <Button type="button" key={variable.id} size="sm" variant="outline"
                    onClick={() => insertVariable(variable.id)}>{variable.label}</Button>
                ))}
              </div>
            </div>
          </>
        )}
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Ativar gatilho
        </label>
        {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" disabled={!event || !action || !audience || !message.trim() || (chooseClassroom && !classroomId)}>
            {saving ? "Salvando…" : "Salvar gatilho"}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
        </div>
      </fieldset>
    </form>
  );
}
