import { useCallback, useMemo, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ChevronRight, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/feedback";
import { useBrazilGeo, useLocations, useStateCities } from "@/hooks/use-locations";
import {
  boxOf,
  contains,
  matchCity,
  project,
  unionBox,
  type CityGeo,
} from "@/lib/locations";
import { cn, number } from "@/lib/utils";
import BrazilMap, { type MapDot } from "./brazil-map";

interface Place {
  id: string;
  uf: string;
  name: string;
  /** Chaves de cidade da ficha que apontam para este município. */
  keys: string[];
  students: number;
  geo: CityGeo | null;
}

interface Row {
  key: string;
  label: string;
  detail?: string;
  students: number;
  onSelect?: () => void;
}

const students = (count: number) =>
  `${number(count)} ${count === 1 ? "estudante" : "estudantes"}`;

/** Mapa de onde moram os estudantes: Brasil → estado → cidade (bairros). */
export default function LocationsCard({ classroomId }: { classroomId: string }) {
  const report = useLocations(classroomId);
  const brazil = useBrazilGeo();
  const data = report.data;
  const ufs = useMemo(() => data?.states.map((state) => state.uf) ?? [], [data]);
  const stateQueries = useStateCities(ufs);
  const [selection, setSelection] = useState<{ uf: string | null; city: number | null }>({
    uf: null,
    city: null,
  });
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const geoByUf = useMemo(() => {
    const map = new Map<string, CityGeo[]>();
    stateQueries.forEach((query, index) => {
      if (query.data) map.set(ufs[index], query.data.cities);
    });
    return map;
  }, [stateQueries, ufs]);
  const statesFailed = stateQueries.some((query) => query.isError);

  // Cidades da ficha agrupadas pelo município do IBGE a que correspondem.
  const places = useMemo<Place[]>(() => {
    const grouped = new Map<string, Place>();
    for (const city of data?.cities ?? []) {
      const geo = matchCity(geoByUf.get(city.uf) ?? [], city.city_key);
      const id = geo ? `${city.uf}|${geo.code}` : `${city.uf}|?${city.city_key}`;
      const place = grouped.get(id);
      if (place) {
        place.students += city.students;
        place.keys.push(city.city_key);
      } else
        grouped.set(id, {
          id,
          uf: city.uf,
          name: geo?.name ?? city.city,
          keys: [city.city_key],
          students: city.students,
          geo,
        });
    }
    return [...grouped.values()].sort(
      (a, b) => b.students - a.students || a.name.localeCompare(b.name, "pt-BR"),
    );
  }, [data, geoByUf]);

  const uf = selection.uf && ufs.includes(selection.uf) ? selection.uf : null;
  const place = uf
    ? (places.find((item) => item.uf === uf && item.geo?.code === selection.city) ?? null)
    : null;
  const level = place ? "city" : uf ? "state" : "brazil";
  const stateGeo = brazil.data?.states.find((state) => state.uf === uf) ?? null;
  const stateName = (code: string) =>
    brazil.data?.states.find((state) => state.uf === code)?.name ?? code;

  const stateStudents = useMemo(
    () => new Map((data?.states ?? []).map((state) => [state.uf, state.students])),
    [data],
  );
  const cityStudents = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of places)
      if (item.uf === uf && item.geo) map.set(item.geo.code, item.students);
    return map;
  }, [places, uf]);

  const focus = useMemo(() => {
    if (!brazil.data) return null;
    if (place?.geo) return boxOf(place.geo.bbox);
    if (stateGeo) return boxOf(stateGeo.bbox);
    return unionBox(brazil.data.states.map((state) => boxOf(state.bbox)));
  }, [brazil.data, stateGeo, place]);

  const go = useCallback((next: { uf: string | null; city: number | null }) => {
    setActiveKey(null);
    setSelection(next);
  }, []);
  const back = () => go(place ? { uf, city: null } : { uf: null, city: null });

  // Bairros da cidade aberta, com a posição quando o servidor já a localizou.
  const neighborhoods = useMemo(() => {
    if (!data || !place || !brazil.data) return [];
    const cityBox = place.geo ? boxOf(place.geo.bbox) : null;
    return data.neighborhoods
      .filter((item) => item.uf === place.uf && place.keys.includes(item.city_key))
      .map((item) => {
        const point =
          item.latitude !== null && item.longitude !== null
            ? project(brazil.data.projection, item.longitude, item.latitude)
            : null;
        const inside = point && cityBox && contains(cityBox, point[0], point[1]);
        return { ...item, point: inside ? point : null };
      });
  }, [data, place, brazil.data]);

  const dots = useMemo<MapDot[]>(() => {
    if (level === "city")
      return neighborhoods.flatMap((item) =>
        item.point
          ? [{ key: item.key, label: item.name, students: item.students, x: item.point[0], y: item.point[1] }]
          : [],
      );
    return places
      .filter((item) => item.geo && (level === "brazil" || item.uf === uf))
      .map((item) => ({
        key: item.id,
        label: item.name,
        students: item.students,
        x: item.geo!.center[0],
        y: item.geo!.center[1],
        onSelect: () => go({ uf: item.uf, city: item.geo!.code }),
      }));
  }, [go, level, neighborhoods, places, uf]);

  const rows = ((): Row[] => {
    if (!data) return [];
    if (level === "brazil")
      return data.states.map((state) => ({
        key: state.uf,
        label: stateName(state.uf),
        students: state.students,
        onSelect: () => go({ uf: state.uf, city: null }),
      }));
    if (level === "state") {
      const loaded = geoByUf.has(uf!);
      return places
        .filter((item) => item.uf === uf)
        .map((item) => ({
          key: item.id,
          label: item.name,
          detail: loaded && !item.geo ? "sem posição no mapa" : undefined,
          students: item.students,
          onSelect: item.geo ? () => go({ uf: item.uf, city: item.geo!.code }) : undefined,
        }));
    }
    const listed = neighborhoods.reduce((sum, item) => sum + item.students, 0);
    const withoutNeighborhood = place!.students - listed;
    return [
      ...neighborhoods.map((item) => ({
        key: item.key,
        label: item.name,
        detail: item.point ? undefined : "sem posição no mapa",
        students: item.students,
      })),
      ...(withoutNeighborhood > 0
        ? [{ key: "_none", label: "Bairro não informado", students: withoutNeighborhood }]
        : []),
    ];
  })();

  if (report.isPending || brazil.isPending)
    return (
      <Card className="glass min-w-0 gap-0 p-4 sm:p-5">
        <div role="status">
          <span className="sr-only">Carregando mapa…</span>
          <Skeleton aria-hidden="true" className="mb-5 h-4 w-48" />
          <Skeleton aria-hidden="true" className="h-[340px] w-full sm:h-[460px]" />
        </div>
      </Card>
    );
  if (report.error || brazil.error || !data || !brazil.data || !focus)
    return (
      <ErrorState
        error={
          (report.error ?? brazil.error ?? new Error("Não foi possível carregar o mapa.")) as Error
        }
        retry={() => {
          void report.refetch();
          void brazil.refetch();
        }}
      />
    );

  const total = data.totals;
  const maxStudents = Math.max(1, ...rows.map((row) => row.students));
  const unpositioned = neighborhoods.filter((item) => !item.point).length;
  const inView =
    level === "city" ? place!.students : level === "state" ? (stateStudents.get(uf!) ?? 0) : total.located;
  const title = place?.name ?? (uf ? stateName(uf) : "Brasil");
  const rowsTitle = level === "brazil" ? "Estados" : level === "state" ? "Cidades" : "Bairros";

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && level !== "brazil") {
      event.stopPropagation();
      back();
    }
  }

  return (
    <Card
      className="glass min-w-0 gap-0 p-4 sm:p-5"
      onKeyDown={onKeyDown}
      aria-labelledby="locations-title"
      role="region"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="locations-title" className="text-[15px] font-semibold tracking-tight">
            Onde moram os estudantes
          </h2>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {number(total.located)} de {number(total.students)}{" "}
            {total.students === 1 ? "estudante" : "estudantes"} com endereço cadastrado
            {total.without_location > 0 && ` · ${number(total.without_location)} sem endereço`}
          </p>
        </div>
        <nav aria-label="Navegação do mapa" className="flex min-w-0 items-center gap-1">
          {level !== "brazil" && (
            <Button variant="outline" size="sm" onClick={back} aria-label="Voltar um nível">
              <ArrowLeft />
              Voltar
            </Button>
          )}
          <ol className="m-0 flex min-w-0 list-none items-center gap-0.5 p-0 text-xs">
            <li>
              <Button
                variant="ghost"
                size="sm"
                className={cn(level === "brazil" && "font-semibold")}
                aria-current={level === "brazil" ? "page" : undefined}
                onClick={() => go({ uf: null, city: null })}
              >
                Brasil
              </Button>
            </li>
            {uf && (
              <li className="flex items-center">
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(level === "state" && "font-semibold")}
                  aria-current={level === "state" ? "page" : undefined}
                  onClick={() => go({ uf, city: null })}
                >
                  {stateName(uf)}
                </Button>
              </li>
            )}
            {place && (
              <li className="flex min-w-0 items-center">
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span aria-current="page" className="truncate px-2 text-sm font-semibold">
                  {place.name}
                </span>
              </li>
            )}
          </ol>
        </nav>
      </div>

      {total.located === 0 ? (
        <EmptyState
          title="Ainda não há endereços cadastrados"
          description="O mapa usa o endereço das fichas importadas do SGGE. Importe as fichas para ver onde os estudantes moram."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="min-w-0">
            <BrazilMap
              geo={brazil.data}
              focus={focus}
              focusUf={uf}
              focusCityCode={place?.geo?.code ?? null}
              cities={uf ? (geoByUf.get(uf) ?? null) : null}
              stateStudents={stateStudents}
              cityStudents={cityStudents}
              dots={dots}
              activeKey={activeKey}
              detailed={level === "city"}
              labels={level !== "brazil"}
              onActive={setActiveKey}
              onSelectState={(code) => go({ uf: code, city: null })}
              onSelectCity={(code) => go({ uf, city: code })}
              ariaLabel={`Mapa: ${title}, ${students(inView)}. A lista ao lado traz os mesmos números.`}
            />
            <div aria-live="polite" className="mt-3 min-h-4 text-xs text-muted-foreground">
              {statesFailed && "Não foi possível carregar o contorno de algum estado. A lista continua completa."}
              {level === "city" && unpositioned > 0 && (
                <span className="flex items-center gap-1.5">
                  {data.geocoding.pending > 0 ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      Localizando bairros no mapa ({number(data.geocoding.pending)} restantes)…
                    </>
                  ) : !data.geocoding.enabled ? (
                    "A localização de bairros no mapa não está ativada neste servidor."
                  ) : (
                    "Alguns bairros não foram encontrados no mapa e aparecem só na lista."
                  )}
                </span>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold">{rowsTitle}</h3>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {students(inView)} · {number(rows.length)} {rows.length === 1 ? "local" : "locais"}
              </span>
            </div>
            <ol className="m-0 max-h-[420px] list-none space-y-0.5 overflow-y-auto p-0 pr-1">
              {rows.map((row, index) => {
                const content = (
                  <>
                    <span className="flex items-baseline gap-3">
                      <span className="w-5 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs">
                        <span className="font-medium">{row.label}</span>
                        {row.detail && (
                          <span className="ml-1.5 text-muted-foreground">{row.detail}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums">
                        {number(row.students)}
                      </span>
                      {row.onSelect && (
                        <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="mt-1.5 ml-8 block h-1.5 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-muted-foreground"
                        style={{ width: `${Math.max(4, (row.students / maxStudents) * 100)}%` }}
                      />
                    </span>
                  </>
                );
                const shared = {
                  onMouseEnter: () => setActiveKey(row.key),
                  onMouseLeave: () => setActiveKey(null),
                  onFocus: () => setActiveKey(row.key),
                  onBlur: () => setActiveKey(null),
                };
                return (
                  <li key={row.key}>
                    {row.onSelect ? (
                      <button
                        type="button"
                        onClick={row.onSelect}
                        className="block w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-accent"
                        {...shared}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="rounded-md px-2 py-2" {...shared}>
                        {content}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      <p className="mt-5 border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Mostra quantos estudantes moram em cada estado, cidade e bairro, a partir das fichas
        importadas. Nenhum nome ou endereço de estudante aparece aqui. A posição dos bairros é
        aproximada (OpenStreetMap) e os contornos vêm do IBGE.
      </p>
    </Card>
  );
}
