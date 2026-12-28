/** Contrato de GET /reports/locations e geometria do mapa (malhas do IBGE em public/maps). */

export interface LocationsReport {
  generated_at: string;
  totals: { students: number; located: number; without_location: number };
  states: { uf: string; students: number }[];
  cities: { uf: string; city: string; city_key: string; students: number }[];
  neighborhoods: {
    uf: string;
    city_key: string;
    key: string;
    name: string;
    students: number;
    latitude: number | null;
    longitude: number | null;
  }[];
  geocoding: { enabled: boolean; pending: number };
}

/** Retângulo no sistema de coordenadas do mapa (unidades, não pixels). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type BBox = [number, number, number, number];

interface Territory {
  /** Caminho SVG (relativo) já projetado. */
  d: string;
  bbox: BBox;
  center: [number, number];
}
export interface StateGeo extends Territory {
  uf: string;
  code: number;
  name: string;
}
export interface CityGeo extends Territory {
  code: number;
  name: string;
  /** Nome normalizado por `placeKey`. */
  key: string;
}
export interface Projection {
  minLon: number;
  maxLat: number;
  kx: number;
  ky: number;
}
export interface BrazilGeo {
  projection: Projection;
  width: number;
  height: number;
  states: StateGeo[];
}
export interface StateCities {
  uf: string;
  cities: CityGeo[];
}

async function loadJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}maps/${path}`, { signal });
  if (!response.ok) throw new Error("Não foi possível carregar o mapa.");
  return response.json() as Promise<T>;
}
export const loadBrazilGeo = (signal?: AbortSignal) => loadJson<BrazilGeo>("brasil.json", signal);
export const loadStateCities = (uf: string, signal?: AbortSignal) =>
  loadJson<StateCities>(`uf/${uf}.json`, signal);

/** Mesma regra de api/app/support/student_location.ts: sem acento, maiúscula, só A-Z e 0-9. */
export function placeKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/**
 * Acha o município da malha para o nome da ficha. Primeiro o nome exato; depois, só se houver um
 * único município que contenha o nome como palavras inteiras ("Itamaracá" → "Ilha de Itamaracá").
 * Em dúvida, não escolhe: a cidade aparece na lista como "sem posição no mapa".
 */
export function matchCity(cities: CityGeo[], key: string): CityGeo | null {
  const exact = cities.find((city) => city.key === key);
  if (exact) return exact;
  const padded = ` ${key} `;
  const candidates = cities.filter((city) => ` ${city.key} `.includes(padded));
  return candidates.length === 1 ? candidates[0] : null;
}

export function project(projection: Projection, longitude: number, latitude: number): [number, number] {
  return [
    (longitude - projection.minLon) * projection.kx,
    (projection.maxLat - latitude) * projection.ky,
  ];
}

export function boxOf(bbox: BBox): Box {
  return { x: bbox[0], y: bbox[1], w: bbox[2] - bbox[0], h: bbox[3] - bbox[1] };
}

export function unionBox(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((box) => box.x + box.w)) - x,
    h: Math.max(...boxes.map((box) => box.y + box.h)) - y,
  };
}

/** Ajusta a área ao formato da tela, com folga, mantendo-a centralizada. */
export function fitBox(box: Box, aspect: number, padding = 0.1): Box {
  let w = box.w * (1 + padding * 2);
  let h = box.h * (1 + padding * 2);
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
}

export function contains(box: Box, x: number, y: number, margin = 0.25) {
  return (
    x >= box.x - box.w * margin &&
    x <= box.x + box.w * (1 + margin) &&
    y >= box.y - box.h * margin &&
    y <= box.y + box.h * (1 + margin)
  );
}

/** Zoom natural: o centro anda em linha reta e a largura varia em escala logarítmica. */
export function mixBox(from: Box, to: Box, t: number): Box {
  const w = Math.exp(Math.log(from.w) + (Math.log(to.w) - Math.log(from.w)) * t);
  const h = Math.exp(Math.log(from.h) + (Math.log(to.h) - Math.log(from.h)) * t);
  const cx = from.x + from.w / 2 + (to.x + to.w / 2 - (from.x + from.w / 2)) * t;
  const cy = from.y + from.h / 2 + (to.y + to.h / 2 - (from.y + from.h / 2)) * t;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
