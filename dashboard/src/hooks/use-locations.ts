import { useQueries, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
  loadBrazilGeo,
  loadStateCities,
  type LocationsReport,
} from "@/lib/locations";

const FOREVER = { staleTime: Infinity, gcTime: Infinity, retry: 1 } as const;

/** Estudantes por estado, cidade e bairro. Enquanto há bairros sendo localizados, atualiza sozinho. */
export function useLocations(classroomId: string) {
  return useQuery({
    queryKey: ["locations", classroomId],
    queryFn: ({ signal }) =>
      api<LocationsReport>("/reports/locations", {
        query: { classroom_id: classroomId || undefined },
        signal,
      }),
    staleTime: 60_000,
    refetchInterval: (query) =>
      query.state.data?.geocoding.pending ? 5_000 : false,
  });
}

export function useBrazilGeo() {
  return useQuery({
    queryKey: ["map", "brasil"],
    queryFn: ({ signal }) => loadBrazilGeo(signal),
    ...FOREVER,
  });
}

/** Municípios dos estados informados, carregados em paralelo e guardados em cache. */
export function useStateCities(ufs: string[]) {
  return useQueries({
    queries: ufs.map((uf) => ({
      queryKey: ["map", "uf", uf],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        loadStateCities(uf, signal),
      ...FOREVER,
    })),
  });
}
