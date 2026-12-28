// Gera as malhas do mapa do painel (public/maps) a partir do IBGE.
//
//   node scripts/build-map-data.mjs
//
// - public/maps/brasil.json    : contorno dos 27 estados
// - public/maps/uf/<UF>.json   : municípios de cada estado
//
// Todos os arquivos usam a MESMA projeção (equiretangular, escala fixa), então o zoom de Brasil →
// estado → cidade é só trocar a área visível do SVG. Fonte: IBGE, API de malhas
// (servicodados.ibge.gov.br/api/v3/malhas). Sem dependências: baixa, simplifica
// (Douglas-Peucker), projeta e escreve um path SVG por território.
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = new URL("../public/maps/", import.meta.url);
const IBGE = "https://servicodados.ibge.gov.br/api";

// Projeção: 1000 unidades por grau de latitude; a longitude é encolhida pelo cosseno de -14°
// (centro do Brasil), como no mapa do ReadBible. Os arquivos repetem esses números.
const UNITS_PER_DEGREE = 1000;
const PROJECTION = {
  minLon: -74.2,
  maxLat: 5.6,
  kx: Math.round(UNITS_PER_DEGREE * Math.cos((14 * Math.PI) / 180) * 10_000) / 10_000,
  ky: UNITS_PER_DEGREE,
};
const WIDTH = Math.round((-34.5 - PROJECTION.minLon) * PROJECTION.kx);
const HEIGHT = Math.round((PROJECTION.maxLat + 34) * PROJECTION.ky);

// Tolerância da simplificação, em unidades (1 unidade ≈ 110 m). Nos municípios ela é proporcional
// ao tamanho, para que um município pequeno continue com contorno liso quando o mapa dá zoom nele.
const BRAZIL_TOLERANCE = () => 1.2;
const CITY_TOLERANCE = (diagonal) => Math.min(8, Math.max(0.1, diagonal * 0.002));
const MIN_RING_AREA = 3; // unidades²; abaixo disso o anel some (o maior de cada território fica)

const STATES = [
  [11, "RO", "Rondônia"], [12, "AC", "Acre"], [13, "AM", "Amazonas"], [14, "RR", "Roraima"],
  [15, "PA", "Pará"], [16, "AP", "Amapá"], [17, "TO", "Tocantins"], [21, "MA", "Maranhão"],
  [22, "PI", "Piauí"], [23, "CE", "Ceará"], [24, "RN", "Rio Grande do Norte"], [25, "PB", "Paraíba"],
  [26, "PE", "Pernambuco"], [27, "AL", "Alagoas"], [28, "SE", "Sergipe"], [29, "BA", "Bahia"],
  [31, "MG", "Minas Gerais"], [32, "ES", "Espírito Santo"], [33, "RJ", "Rio de Janeiro"],
  [35, "SP", "São Paulo"], [41, "PR", "Paraná"], [42, "SC", "Santa Catarina"],
  [43, "RS", "Rio Grande do Sul"], [50, "MS", "Mato Grosso do Sul"], [51, "MT", "Mato Grosso"],
  [52, "GO", "Goiás"], [53, "DF", "Distrito Federal"],
];

// Mesma regra de api/app/support/student_location.ts (placeKey): sem acento, maiúscula, só A-Z0-9.
const placeKey = (value) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

async function download(path, attempts = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${IBGE}${path}`, { signal: AbortSignal.timeout(90_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === attempts) throw new Error(`${path}: ${error.message}`, { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

const project = ([lon, lat]) => [
  (lon - PROJECTION.minLon) * PROJECTION.kx,
  (PROJECTION.maxLat - lat) * PROJECTION.ky,
];

function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0;
    let index = -1;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const distance = Math.abs(dy * points[i][0] - dx * points[i][1] + bx * ay - by * ax) / length;
      if (distance > max) {
        max = distance;
        index = i;
      }
    }
    if (max > tolerance && index > 0) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

// Anel fechado (primeiro == último): divide ao meio para o Douglas-Peucker ter uma base.
function simplifyRing(ring, tolerance) {
  const open = ring.slice(0, -1);
  const mid = Math.floor(open.length / 2);
  const first = simplify(open.slice(0, mid + 1), tolerance);
  const second = simplify([...open.slice(mid), open[0]], tolerance);
  return [...first, ...second.slice(1, -1)];
}

const signedArea = (ring) =>
  ring.reduce((sum, [x, y], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    return sum + (x * y2 - x2 * y);
  }, 0) / 2;

function centroid(ring) {
  const area = signedArea(ring);
  if (Math.abs(area) < 1e-6) return ring[0];
  let cx = 0;
  let cy = 0;
  ring.forEach(([x, y], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    const cross = x * y2 - x2 * y;
    cx += (x + x2) * cross;
    cy += (y + y2) * cross;
  });
  return [cx / (6 * area), cy / (6 * area)];
}


// Caminho relativo ("M x y l dx dy ..."): os deslocamentos são pequenos e ocupam bem menos texto
// que coordenadas absolutas de 5 dígitos. Os deltas saem de coordenadas já arredondadas, então
// o erro não se acumula ao longo do anel.
function ring_path(points, factor) {
  const number = (value) => {
    const text = String(Math.round(value * factor) / factor);
    return text.startsWith("0.") ? text.slice(1) : text.startsWith("-0.") ? `-${text.slice(2)}` : text;
  };
  let d = `M${number(points[0][0])} ${number(points[0][1])}l`;
  const steps = [];
  for (let i = 1; i < points.length; i++)
    steps.push(`${number(points[i][0] - points[i - 1][0])} ${number(points[i][1] - points[i - 1][1])}`);
  return `${d}${steps.join(" ")}z`;
}

/** Converte uma feição GeoJSON em path SVG (anéis externos e buracos, regra par-ímpar). */
function shape(feature, toleranceFor, decimals) {
  const { geometry } = feature;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const rings = [];
  for (const polygon of polygons) {
    polygon.forEach((ring, index) => {
      const projected = ring.map(project);
      rings.push({ points: projected, area: Math.abs(signedArea(projected)), outer: index === 0 });
    });
  }
  const outer = rings.filter((ring) => ring.outer);
  const largest = Math.max(...outer.map((ring) => ring.area));
  const xs = outer.flatMap((ring) => ring.points.map(([x]) => x));
  const ys = outer.flatMap((ring) => ring.points.map(([, y]) => y));
  const tolerance = toleranceFor(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
  const factor = 10 ** decimals;
  const round = (value) => Math.round(value * factor) / factor;
  let d = "";
  let main = null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) {
    if (ring.area < MIN_RING_AREA && ring.area !== largest) continue;
    const points = simplifyRing(ring.points, tolerance).map(([x, y]) => [round(x), round(y)]);
    if (points.length < 3) continue;
    d += ring_path(points, factor);
    if (ring.outer) {
      for (const [x, y] of points) {
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
      if (ring.area === largest) main = points;
    }
  }
  const [cx, cy] = centroid(main ?? rings[0].points);
  return { d, bbox: [minX, minY, maxX, maxY], center: [Math.round(cx), Math.round(cy)] };
}

function write(file, data) {
  const url = new URL(file, OUT);
  mkdirSync(new URL(".", url), { recursive: true });
  const text = JSON.stringify(data);
  writeFileSync(url, text);
  console.log(file.padEnd(14), `${(text.length / 1024).toFixed(0).padStart(5)} KB`);
}

const brazil = await download(
  "/v3/malhas/paises/BR?intrarregiao=UF&formato=application/vnd.geo+json&qualidade=minima",
);
const states = STATES.map(([code, uf, name]) => {
  const feature = brazil.features.find((item) => Number(item.properties.codarea) === code);
  if (!feature) throw new Error(`Estado ${uf} não veio na malha do Brasil.`);
  return { uf, code, name, ...shape(feature, BRAZIL_TOLERANCE, 0) };
});
write("brasil.json", { projection: PROJECTION, width: WIDTH, height: HEIGHT, states });

const queue = [...STATES];
async function worker() {
  for (let item = queue.shift(); item; item = queue.shift()) {
    const [code, uf] = item;
    const [mesh, names] = await Promise.all([
      download(
        `/v3/malhas/estados/${code}?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=maxima`,
      ),
      download(`/v1/localidades/estados/${code}/municipios`),
    ]);
    const nameByCode = new Map(names.map((city) => [String(city.id), city.nome]));
    const cities = mesh.features.map((feature) => {
      const cityCode = String(feature.properties.codarea);
      const name = nameByCode.get(cityCode);
      if (!name) throw new Error(`${uf}: município ${cityCode} sem nome.`);
      return { code: Number(cityCode), name, key: placeKey(name), ...shape(feature, CITY_TOLERANCE, 1) };
    });
    // O IBGE às vezes publica o município no cadastro antes da malha. Sem contorno, ele não é
    // desenhado nem recebe ponto; a lista do painel o mostra como "sem posição no mapa".
    const drawn = new Set(cities.map((city) => String(city.code)));
    const missing = names.filter((city) => !drawn.has(String(city.id)));
    if (missing.length)
      console.warn(`${uf}: sem malha no IBGE: ${missing.map((city) => city.nome).join(", ")}`);
    cities.sort((a, b) => a.code - b.code);
    write(`uf/${uf}.json`, { uf, cities });
  }
}
await Promise.all([worker(), worker(), worker()]);
