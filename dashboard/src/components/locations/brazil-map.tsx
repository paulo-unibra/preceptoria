import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  fitBox,
  mixBox,
  type Box,
  type BrazilGeo,
  type CityGeo,
} from "@/lib/locations";
import { number } from "@/lib/utils";

export interface MapDot {
  key: string;
  label: string;
  students: number;
  x: number;
  y: number;
  onSelect?: () => void;
}

const ZOOM_MS = 600;
// Terra: um tom do texto sobre o fundo do card, para o contorno aparecer no claro e no escuro.
const LAND = "color-mix(in srgb, var(--ink) 9%, var(--panel))";
const tint = (students: number, max: number) =>
  `color-mix(in srgb, var(--ink) ${Math.round(16 + 44 * Math.sqrt(students / Math.max(1, max)))}%, ${LAND})`;
const dotRadius = (students: number, detailed: boolean) =>
  Math.min(detailed ? 20 : 15, (detailed ? 5 : 3.5) + 1.8 * Math.sqrt(students));


interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const overlaps = (a: Rect, b: Rect) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Escolhe, do maior para o menor, os rótulos que cabem sem cobrir pontos nem outros rótulos. */
function visibleLabels(dots: MapDot[], box: Box, size: { w: number; h: number }, detailed: boolean) {
  if (dots.length > 80) return new Set<string>();
  const spot = dots.map((dot) => {
    const x = ((dot.x - box.x) / box.w) * size.w;
    const y = ((dot.y - box.y) / box.h) * size.h;
    const r = dotRadius(dot.students, detailed);
    return { dot, x, y, r, area: { x0: x - r, y0: y - r, x1: x + r, y1: y + r } };
  });
  const placed: Rect[] = [];
  const shown = new Set<string>();
  for (const { dot, x, y, r } of spot) {
    const label: Rect = { x0: x + r + 3, y0: y - 8, x1: x + r + 3 + dot.label.length * 6.4 + 4, y1: y + 8 };
    if (label.x1 > size.w || label.y0 < 0 || label.y1 > size.h) continue;
    if (placed.some((other) => overlaps(label, other))) continue;
    if (spot.some((other) => other.dot !== dot && overlaps(label, other.area))) continue;
    placed.push(label);
    shown.add(dot.key);
  }
  return shown;
}

/** Câmera: anima a área visível (viewBox) até o novo enquadramento. */
function useCamera(target: Box | null) {
  const [box, setBox] = useState<Box | null>(null);
  const shown = useRef<Box | null>(null);
  useEffect(() => {
    if (!target) return;
    const from = shown.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = !from || reduced ? 1 : ZOOM_MS;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const next = !from || t === 1 ? target : mixBox(from, target, eased);
      shown.current = next;
      setBox(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return box;
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      setSize((previous) =>
        previous && Math.abs(previous.w - width) < 1 && Math.abs(previous.h - height) < 1
          ? previous
          : { w: width, h: height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, size };
}

const StatesLayer = memo(function StatesLayer({
  geo,
  students,
  focusUf,
  onSelect,
}: {
  geo: BrazilGeo;
  students: Map<string, number>;
  focusUf: string | null;
  onSelect: (uf: string) => void;
}) {
  const max = Math.max(1, ...students.values());
  return (
    <g aria-hidden="true">
      {geo.states.map((state) => {
        const count = students.get(state.uf) ?? 0;
        return (
          <path
            key={state.uf}
            d={state.d}
            className="map-shape"
            data-selectable={count > 0}
            fill={count && focusUf !== state.uf ? tint(count, max) : LAND}
            fillRule="evenodd"
            opacity={focusUf && focusUf !== state.uf ? 0.45 : 1}
            onClick={count ? () => onSelect(state.uf) : undefined}
          />
        );
      })}
    </g>
  );
});

const CitiesLayer = memo(function CitiesLayer({
  cities,
  students,
  focusCode,
  onSelect,
}: {
  cities: CityGeo[];
  students: Map<number, number>;
  focusCode: number | null;
  onSelect: (code: number) => void;
}) {
  const max = Math.max(1, ...students.values());
  return (
    <g aria-hidden="true">
      {cities.map((city) => {
        const count = students.get(city.code) ?? 0;
        const focused = city.code === focusCode;
        return (
          <path
            key={city.code}
            d={city.d}
            className="map-shape"
            data-selectable={count > 0}
            data-focused={focused}
            fill={focused ? "var(--panel)" : count ? tint(count, max) : LAND}
            fillRule="evenodd"
            opacity={focusCode && !focused ? 0.4 : 1}
            onClick={count ? () => onSelect(city.code) : undefined}
          />
        );
      })}
    </g>
  );
});

interface BrazilMapProps {
  geo: BrazilGeo;
  /** Área (em unidades do mapa) que deve ocupar a tela. */
  focus: Box;
  focusUf: string | null;
  focusCityCode: number | null;
  /** Municípios do estado em foco; `null` enquanto carrega ou no nível Brasil. */
  cities: CityGeo[] | null;
  stateStudents: Map<string, number>;
  cityStudents: Map<number, number>;
  dots: MapDot[];
  activeKey: string | null;
  detailed: boolean;
  /** Mostra os nomes ao lado dos pontos que couberem (desligado no mapa do Brasil inteiro). */
  labels: boolean;
  onActive: (key: string | null) => void;
  onSelectState: (uf: string) => void;
  onSelectCity: (code: number) => void;
  ariaLabel: string;
}

export default function BrazilMap({
  geo,
  focus,
  focusUf,
  focusCityCode,
  cities,
  stateStudents,
  cityStudents,
  dots,
  activeKey,
  detailed,
  labels,
  onActive,
  onSelectState,
  onSelectCity,
  ariaLabel,
}: BrazilMapProps) {
  const { ref, size } = useSize();
  const target = useMemo(
    () => (size ? fitBox(focus, size.w / size.h, focusUf ? 0.12 : 0.02) : null),
    [focus, size, focusUf],
  );
  const box = useCamera(target);
  const unit = box && size ? box.w / size.w : 0; // unidades do mapa por pixel de tela
  const ordered = useMemo(
    () => [...dots].sort((a, b) => b.students - a.students),
    [dots],
  );
  const active = dots.find((dot) => dot.key === activeKey);
  const labelled = useMemo(
    () => (labels && box && size ? visibleLabels(ordered, box, size, detailed) : new Set<string>()),
    [labels, ordered, box, size, detailed],
  );

  return (
    <div
      ref={ref}
      className="relative h-[340px] w-full overflow-hidden rounded-lg border sm:h-[460px]"
    >
      {box && size ? (
        <svg
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={ariaLabel}
          className="absolute inset-0 size-full"
        >
          <StatesLayer
            geo={geo}
            students={stateStudents}
            focusUf={focusUf}
            onSelect={onSelectState}
          />
          {cities && (
            <g className="map-cities">
              <CitiesLayer
                cities={cities}
                students={cityStudents}
                focusCode={focusCityCode}
                onSelect={onSelectCity}
              />
            </g>
          )}
          <g>
            {ordered.map((dot) => {
              const isActive = dot.key === activeKey;
              const radius = dotRadius(dot.students, detailed) * unit;
              return (
                <circle
                  key={dot.key}
                  cx={dot.x}
                  cy={dot.y}
                  r={radius}
                  fill="var(--ink)"
                  fillOpacity={isActive ? 0.95 : activeKey ? 0.3 : 0.62}
                  stroke="var(--panel)"
                  strokeWidth={isActive ? 2 : 1.25}
                  vectorEffect="non-scaling-stroke"
                  className={dot.onSelect ? "cursor-pointer" : undefined}
                  onMouseEnter={() => onActive(dot.key)}
                  onMouseLeave={() => onActive(null)}
                  onClick={dot.onSelect}
                />
              );
            })}
          </g>
          <g aria-hidden="true" className="pointer-events-none">
            {ordered
              .filter((dot) => labelled.has(dot.key) && dot.key !== activeKey)
              .map((dot) => (
                <text
                  key={dot.key}
                  x={dot.x + (dotRadius(dot.students, detailed) + 4) * unit}
                  y={dot.y}
                  fontSize={11 * unit}
                  dominantBaseline="central"
                  fill="var(--ink)"
                  stroke="var(--panel)"
                  strokeWidth={3 * unit}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  fontWeight={500}
                >
                  {dot.label}
                </text>
              ))}
          </g>
        </svg>
      ) : null}
      {active && box && size && (
        <div
          role="status"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-popover-foreground shadow-md"
          style={{
            left: `${Math.min(88, Math.max(12, ((active.x - box.x) / box.w) * 100))}%`,
            top: `${Math.max(34, ((active.y - box.y) / box.h) * size.h - dotRadius(active.students, detailed) - 6)}px`,
          }}
        >
          <span className="font-medium">{active.label}</span>
          <span className="ml-2 tabular-nums text-muted-foreground">
            {number(active.students)} {active.students === 1 ? "estudante" : "estudantes"}
          </span>
        </div>
      )}
    </div>
  );
}
