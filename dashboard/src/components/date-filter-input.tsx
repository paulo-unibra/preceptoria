import { useId, useState, type ChangeEvent } from "react";
import { CalendarDays } from "lucide-react";
import { Popover } from "radix-ui";
import { DayPicker } from "react-day-picker";
import { ptBR } from "react-day-picker/locale";
import "react-day-picker/style.css";
import { cn, dateISO } from "@/lib/utils";

function mask(digits: string) {
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)]
    .filter(Boolean)
    .join("/");
}

function parseDate(value: string) {
  const [day, month, year] = value.split("/");
  if (value.length !== 10 || year < "0001") return null;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

export function DateFilterInput({
  label,
  value,
  max,
  onCommit,
}: {
  label: string;
  value: string;
  max: string;
  onCommit: (iso: string) => void;
}) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [edit, setEdit] = useState<{ base: string; text: string; error?: string }>();
  const draft = edit?.base === value ? edit : undefined;
  const selected = new Date(`${value}T12:00:00`);
  const lastDay = new Date(`${max}T12:00:00`);

  function change(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const raw = input.value;
    const digitsBeforeCaret = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, "");
    const text = mask(raw.replace(/\D/g, ""));
    const caret = mask(digitsBeforeCaret).length;
    input.value = text;
    input.setSelectionRange(caret, caret);
    setEdit({ base: value, text });
  }

  function commit() {
    if (!draft) return;
    const iso = parseDate(draft.text);
    if (!iso || iso > max) {
      setEdit({ ...draft, error: iso ? "Informe uma data até hoje." : "Informe uma data válida no formato DD/MM/AAAA." });
      return;
    }
    setEdit(undefined);
    if (iso !== value) onCommit(iso);
  }

  return (
    <div className="filter-field">
      <label htmlFor={inputId}>{label}</label>
      <div className="relative">
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/AAAA"
          value={draft?.text ?? value.split("-").reverse().join("/")}
          className={cn("filter-control w-full pr-10", draft?.error && "border-destructive")}
          aria-invalid={draft?.error ? true : undefined}
          aria-describedby={draft?.error ? errorId : undefined}
          onChange={change}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
            if (event.key === "Escape") setEdit(undefined);
            const input = event.currentTarget;
            const caret = input.selectionStart;
            if (caret === null || caret !== input.selectionEnd) return;
            if (event.key === "Backspace" && input.value[caret - 1] === "/") {
              input.setSelectionRange(caret - 2, caret);
            }
            if (event.key === "Delete" && input.value[caret] === "/") {
              input.setSelectionRange(caret, caret + 2);
            }
          }}
        />
        <Popover.Root open={calendarOpen} onOpenChange={setCalendarOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={`Abrir calendário: ${label}`}
              className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            >
              <CalendarDays className="size-4" aria-hidden="true" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              aria-label={`Calendário: ${label}`}
              align="end"
              sideOffset={6}
              collisionPadding={8}
              className="z-50 max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-16px)] overflow-auto rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg"
            >
              <DayPicker
                mode="single"
                required
                locale={ptBR}
                captionLayout="dropdown"
                navLayout="after"
                autoFocus
                selected={selected}
                defaultMonth={selected}
                startMonth={new Date(Math.min(1900, selected.getFullYear()), 0, 1)}
                endMonth={lastDay}
                today={lastDay}
                disabled={{ after: lastDay }}
                className="[--rdp-accent-color:var(--primary)] [--rdp-accent-background-color:var(--accent)] [--rdp-day-height:36px] [--rdp-day-width:36px] [--rdp-day_button-height:34px] [--rdp-day_button-width:34px]"
                onSelect={(date) => {
                  const iso = dateISO(date);
                  setEdit(undefined);
                  setCalendarOpen(false);
                  if (iso !== value) onCommit(iso);
                }}
              />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
      {draft?.error && <span id={errorId} className="text-destructive" role="alert">{draft.error}</span>}
    </div>
  );
}
