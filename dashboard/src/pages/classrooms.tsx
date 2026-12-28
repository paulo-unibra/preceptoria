import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useDebounce } from "@/hooks/use-debounce";
import type { Classroom, Page, User } from "@/lib/types";
import { SHIFT_LABELS } from "../../../src/lib/format";
import { number } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, ErrorState, Loading } from "@/components/feedback";
import { PanelHeading } from "@/components/page-heading";

interface Row extends Classroom {
  users_count?: number;
}
type Member = Pick<User, "id" | "full_name" | "email" | "role" | "is_active">;

const control =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const ROLE_LABELS = {
  admin: "Administração",
  coordenacao: "Coordenação",
  preceptor: "Preceptor(a)",
};
const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export default function Classrooms() {
  const { user } = useAuth();
  return user?.role === "admin" ? <AdminClassrooms /> : <Navigate to="/" replace />;
}

function AdminClassrooms() {
  const client = useQueryClient();
  const [year, setYear] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [team, setTeam] = useState<Row | null>(null);
  const [deactivating, setDeactivating] = useState<Row | null>(null);
  const [notice, setNotice] = useState<{ text: string; created?: Row } | null>(null);

  const list = useQuery({
    queryKey: ["classrooms", "manage"],
    queryFn: ({ signal }) => api<{ data: Row[] }>("/classrooms", { signal }),
  });
  const setActive = useMutation({
    mutationFn: ({ room, active }: { room: Row; active: boolean }) =>
      api(`/classrooms/${room.id}`, { method: "PATCH", body: { is_active: active } }),
    onSuccess: (_, { room, active }) => {
      setDeactivating(null);
      setNotice({ text: `Turma ${room.name} ${active ? "reativada" : "desativada"}.` });
      void client.invalidateQueries({ queryKey: ["classrooms"] });
    },
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;

  const all = list.data.data;
  const years = [...new Set(all.map((room) => room.school_year))].sort((a, b) => b - a);
  const selectedYear = year === "all" ? null : Number(year || years[0] || 0) || null;
  const rooms = all.filter(
    (room) =>
      (selectedYear === null || room.school_year === selectedYear) &&
      (showInactive || room.is_active),
  );
  const hiddenInactive = all.filter(
    (room) => !room.is_active && (selectedYear === null || room.school_year === selectedYear),
  ).length;

  return (
    <div className="space-y-5">
      <Card className="glass gap-4 p-5 sm:p-6">
        <PanelHeading
          title="Cadastro de turmas"
          description="Preceptores e coordenação só enxergam as turmas em que estão na equipe. A importação de fichas também cria a turma, pelo nome do arquivo."
          action={
            <Button disabled={editing !== null} onClick={() => { setNotice(null); setEditing("new"); }}>
              <Plus /> Nova turma
            </Button>
          }
        />
        {notice && (
          <p role="status" className="flex flex-wrap items-center gap-3 text-sm">
            {notice.text}
            {notice.created && (
              <Button size="sm" variant="outline" onClick={() => setTeam(notice.created!)}>
                Definir equipe agora
              </Button>
            )}
          </p>
        )}
        {editing !== null && (
          <ClassroomForm
            key={editing === "new" ? "new" : editing.id}
            room={editing === "new" ? undefined : editing}
            defaultYear={selectedYear ?? years[0] ?? new Date().getFullYear()}
            onCancel={() => setEditing(null)}
            onSaved={(saved, created) => {
              setEditing(null);
              setNotice({
                text: created ? `Turma ${saved.name} criada.` : `Turma ${saved.name} atualizada.`,
                created: created ? saved : undefined,
              });
              void client.invalidateQueries({ queryKey: ["classrooms"] });
            }}
          />
        )}
      </Card>

      <Card className="glass gap-0 overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-4 px-6 pt-6 pb-4">
          <label className="flex items-center gap-2 text-sm font-medium whitespace-nowrap">
            Ano letivo
            <select
              className={`${control} w-auto`}
              value={selectedYear ?? "all"}
              onChange={(event) => setYear(event.target.value)}
            >
              {years.map((item) => <option key={item} value={item}>{item}</option>)}
              <option value="all">Todos</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
            Mostrar inativas{hiddenInactive > 0 && !showInactive ? ` (${hiddenInactive})` : ""}
          </label>
        </div>
        {rooms.length === 0 ? (
          <EmptyState
            title="Nenhuma turma por aqui"
            description={
              all.length === 0
                ? "Crie a primeira turma ou importe fichas do SGGE, que criam a turma pelo nome do arquivo."
                : "Mude o ano letivo ou mostre as turmas inativas."
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Turma</TableHead>
                <TableHead className="hidden md:table-cell">Ano letivo</TableHead>
                <TableHead className="hidden md:table-cell">Turno</TableHead>
                <TableHead className="hidden md:table-cell">Estudantes</TableHead>
                <TableHead className="hidden md:table-cell">Equipe</TableHead>
                <TableHead className="hidden md:table-cell">Situação</TableHead>
                <TableHead className="pr-6 text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rooms.map((room) => {
                const shift = (room.shift && SHIFT_LABELS[room.shift]) || null;
                return (
                  <TableRow key={room.id}>
                    <TableCell className="py-3 pl-6 font-medium">
                      {room.name}
                      {/* Em telas pequenas as demais colunas viram um resumo sob o nome. */}
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground md:hidden">
                        {room.school_year}
                        {shift && <> · {shift}</>} · {number(room.students_count ?? 0)} estud.
                        {!room.is_active && <Badge variant="secondary">Inativa</Badge>}
                        {!room.users_count && <Badge variant="secondary" className="bg-warning-surface text-warning-ink">Sem equipe</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{room.school_year}</TableCell>
                    <TableCell className="hidden md:table-cell">{shift ?? "—"}</TableCell>
                    <TableCell className="hidden md:table-cell">{number(room.students_count ?? 0)}</TableCell>
                    <TableCell className="hidden md:table-cell">
                      {room.users_count ? (
                        `${number(room.users_count)} ${room.users_count === 1 ? "pessoa" : "pessoas"}`
                      ) : (
                        <Badge variant="secondary" className="bg-warning-surface text-warning-ink">Sem equipe</Badge>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant={room.is_active ? "default" : "secondary"}>{room.is_active ? "Ativa" : "Inativa"}</Badge>
                    </TableCell>
                    <TableCell className="pr-6">
                      <div className="ml-auto flex max-w-[9.5rem] flex-wrap justify-end gap-2 md:max-w-none">
                        <Button size="sm" variant="outline" aria-label={`Equipe da turma ${room.name}`} onClick={() => setTeam(room)}>Equipe</Button>
                        <Button size="sm" variant="outline" aria-label={`Editar turma ${room.name}`} disabled={editing !== null} onClick={() => { setNotice(null); setEditing(room); }}>Editar</Button>
                        {room.is_active ? (
                          <Button size="sm" variant="ghost" aria-label={`Desativar turma ${room.name}`} onClick={() => { setActive.reset(); setDeactivating(room); }}>Desativar</Button>
                        ) : (
                          <Button size="sm" variant="ghost" aria-label={`Reativar turma ${room.name}`} disabled={setActive.isPending} onClick={() => setActive.mutate({ room, active: true })}>Reativar</Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {setActive.isError && !deactivating && (
          <p role="alert" className="px-6 pb-4 text-sm text-destructive">{message(setActive.error, "Não foi possível alterar a turma.")}</p>
        )}
      </Card>

      {team && (
        <TeamDialog
          key={team.id}
          room={team}
          onClose={() => setTeam(null)}
          onSaved={(count) => {
            setNotice({ text: `Equipe da turma ${team.name} atualizada (${count} ${count === 1 ? "pessoa" : "pessoas"}).` });
            setTeam(null);
            void client.invalidateQueries({ queryKey: ["classrooms"] });
          }}
        />
      )}

      <Dialog open={deactivating !== null} onOpenChange={(open) => !open && setDeactivating(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Desativar a turma {deactivating?.name}?</DialogTitle>
            <DialogDescription>
              A turma deixa de aparecer nos seletores e não recebe novos lançamentos nem importações de fichas.
              Registros, estudantes e equipe são mantidos, e você pode reativá-la quando quiser.
            </DialogDescription>
          </DialogHeader>
          {setActive.isError && <p role="alert" className="text-sm text-destructive">{message(setActive.error, "Não foi possível desativar a turma.")}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeactivating(null)}>Cancelar</Button>
            <Button disabled={setActive.isPending} onClick={() => deactivating && setActive.mutate({ room: deactivating, active: false })}>
              {setActive.isPending ? "Desativando…" : "Desativar turma"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ClassroomForm({ room, defaultYear, onCancel, onSaved }: {
  room?: Row;
  defaultYear: number;
  onCancel: () => void;
  onSaved: (room: Row, created: boolean) => void;
}) {
  const [name, setName] = useState(room?.name ?? "");
  const [year, setYear] = useState(String(room?.school_year ?? defaultYear));
  const [shift, setShift] = useState(room?.shift ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const valid = name.trim().length > 0 && /^\d{4}$/.test(year);

  async function save(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    if (saving || !valid) return;
    setSaving(true);
    setError("");
    try {
      const body = { name: name.trim(), school_year: Number(year), shift: shift || null };
      const result = await api<{ classroom: Row }>(room ? `/classrooms/${room.id}` : "/classrooms", {
        method: room ? "PATCH" : "POST",
        body,
      });
      onSaved({ ...room, ...result.classroom }, !room);
    } catch (cause) {
      setError(message(cause, "Não foi possível salvar a turma."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(form) => void save(form)} className="border-t border-border pt-4">
      <h2 className="mb-4 font-semibold">{room ? `Editar turma ${room.name}` : "Nova turma"}</h2>
      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1 text-sm font-medium sm:col-span-1">
          <span>Nome</span>
          <Input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="9º ANO A" aria-describedby="classroom-name-hint" />
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Ano letivo</span>
          <Input required inputMode="numeric" pattern="\d{4}" maxLength={4} value={year} onChange={(event) => setYear(event.target.value)} />
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Turno</span>
          <select value={shift} onChange={(event) => setShift(event.target.value)} className={control}>
            <option value="">Não informado</option>
            {Object.entries(SHIFT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p id="classroom-name-hint" className="text-xs text-muted-foreground sm:col-span-3">
          Use o mesmo padrão das fichas do SGGE (ex.: 9º ANO A). A importação reaproveita a turma cujo nome for
          equivalente ("9° A" e "9º ANO A" são a mesma turma), então não é possível criar as duas no mesmo ano.
        </p>
        {error && <p role="alert" className="text-sm text-destructive sm:col-span-3">{error}</p>}
        <div className="flex flex-wrap gap-2 sm:col-span-3">
          <Button type="submit" disabled={!valid}>{saving ? "Salvando…" : room ? "Salvar alterações" : "Criar turma"}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
        </div>
      </fieldset>
    </form>
  );
}

function TeamDialog({ room, onClose, onSaved }: {
  room: Row;
  onClose: () => void;
  onSaved: (count: number) => void;
}) {
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim());
  const [picked, setPicked] = useState<Map<number, Member> | null>(null);
  const [error, setError] = useState("");

  const members = useQuery({
    queryKey: ["classroom-team", room.id],
    queryFn: ({ signal }) => api<{ data: Member[] }>(`/classrooms/${room.id}/users`, { signal }),
  });
  const staff = useQuery({
    queryKey: ["staff", q],
    queryFn: ({ signal }) =>
      api<Page<Member>>("/users", { query: { q: q || undefined, is_active: true, per_page: 100 }, signal }),
    placeholderData: (previous) => previous,
  });
  const save = useMutation({
    mutationFn: (ids: number[]) => api(`/classrooms/${room.id}/users`, { method: "PUT", body: { user_ids: ids } }),
    onSuccess: (_, ids) => onSaved(ids.length),
    onError: (cause) => setError(message(cause, "Não foi possível salvar a equipe.")),
  });

  const current = members.data?.data;
  // A seleção guarda a pessoa inteira, para ela continuar na lista mesmo quando a busca não a traz.
  const selected = picked ?? new Map((current ?? []).map((member) => [member.id, member]));
  const hits = (staff.data?.data ?? []).filter((member) => member.role !== "admin");
  const byId = new Map<number, Member>();
  for (const member of selected.values()) byId.set(member.id, member);
  for (const member of hits) byId.set(member.id, member);
  const people = [...byId.values()]
    .filter((member) => !q || selected.has(member.id) || hits.some((hit) => hit.id === member.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR"));
  const total = staff.data?.meta.total ?? 0;

  function toggle(member: Member) {
    const next = new Map(selected);
    if (!next.delete(member.id)) next.set(member.id, member);
    setPicked(next);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader className="pr-6">
          <DialogTitle>Equipe da turma {room.name}</DialogTitle>
          <DialogDescription>
            Marque quem atende esta turma. Preceptores e coordenadores só veem as turmas em que estão marcados.
          </DialogDescription>
        </DialogHeader>
        {members.isError ? (
          <ErrorState error={members.error} retry={() => void members.refetch()} />
        ) : members.isPending ? (
          <Loading />
        ) : (
          <div className="space-y-3">
            <Input aria-label="Buscar pessoa" type="search" placeholder="Buscar por nome ou e-mail" value={search} onChange={(event) => setSearch(event.target.value)} />
            {staff.isError && <p role="alert" className="text-sm text-destructive">{message(staff.error, "Não foi possível buscar usuários.")}</p>}
            {people.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {q ? "Ninguém encontrado para essa busca." : "Ainda não há preceptores nem coordenadores cadastrados."}
              </p>
            ) : (
              <ul className="max-h-[42svh] divide-y divide-border overflow-y-auto rounded-md border">
                {people.map((member) => (
                  <li key={member.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-accent">
                      <input type="checkbox" checked={selected.has(member.id)} onChange={() => toggle(member)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{member.full_name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{member.email}</span>
                      </span>
                      {!member.is_active && <Badge variant="secondary">Inativo</Badge>}
                      <Badge variant="secondary">{ROLE_LABELS[member.role]}</Badge>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {total > 100 && !q && (
              <p className="text-xs text-muted-foreground">Mostrando as primeiras 100 pessoas de {number(total)}. Use a busca para achar as demais.</p>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-muted-foreground" aria-live="polite">
            {selected.size} {selected.size === 1 ? "selecionada" : "selecionadas"}
          </span>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!current || save.isPending} onClick={() => { setError(""); save.mutate([...selected.keys()]); }}>
            {save.isPending ? "Salvando…" : "Salvar equipe"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
