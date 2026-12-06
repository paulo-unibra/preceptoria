import { useAsync } from '@/hooks/use-async';
import type { Classroom, RankingResponse } from '@/lib/types';
import { fetchClassroomRanking } from './fetch-classroom-ranking';

export function useClassroomRanking(
  classroom: Classroom | null,
  kind: RankingResponse['kind'] = 'annual',
) {
  const classroomId = classroom?.id;
  const schoolYear = classroom?.school_year;
  const request = useAsync(
    async () => {
      if (classroomId === undefined || schoolYear === undefined) return null;
      return { classroomId, schoolYear, ranking: await fetchClassroomRanking(classroomId, schoolYear, kind) };
    },
    [classroomId, schoolYear, kind],
    { enabled: classroomId !== undefined, reloadOnFocus: true },
  );

  // A consulta mantém o último resultado enquanto atualiza. Só exiba os dados do filtro atual.
  const result = request.data;
  const data = result && result.classroomId === classroomId && result.schoolYear === schoolYear && result.ranking.kind === kind
    ? result.ranking
    : null;

  return { ...request, data };
}
