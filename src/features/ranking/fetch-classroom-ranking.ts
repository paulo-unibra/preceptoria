import { api, ApiError } from '@/lib/api';
import type { ClassroomReport, RankingEntry, RankingResponse, RosterStudent, TimelineItem } from '@/lib/types';

const roundScore = (value: number) => Math.round(value * 100) / 100;

function uniformRate(items: TimelineItem[]) {
  let observed = 0;
  let adequate = 0;
  for (const item of items) {
    if (item.type !== 'uniform_check') continue;
    const { uniform_status, footwear_status } = item.data;
    if (uniform_status === 'not_observed' && footwear_status === 'not_observed') continue;
    observed++;
    if (uniform_status !== 'inadequate' && footwear_status !== 'inadequate') adequate++;
  }
  return observed ? adequate / observed : null;
}

// Versões antigas da API já oferecem os registros do ano e os pesos em uso.
async function fetchAnnualRankingFromReport(classroomId: number, schoolYear: number): Promise<RankingResponse> {
  const period = { from: `${schoolYear}-01-01`, to: `${schoolYear}-12-31` };
  const [{ criteria }, report, roster] = await Promise.all([
    api<{ criteria: RankingResponse['criteria'] }>('/ranking/criteria'),
    api<ClassroomReport>(`/reports/classrooms/${classroomId}`, {
      query: { ...period, types: 'attendance,uniform_check,occurrence', include_items: true },
    }),
    api<{ data: { student: RosterStudent }[] }>('/attendances/roster', {
      query: { classroom_id: classroomId, date: period.from },
    }),
  ]);
  const activeStudents = new Set(roster.data.map(({ student }) => student.id));
  const weights = { ...criteria.weights, progress: 0 };
  const entries: Omit<RankingEntry, 'position'>[] = [];

  for (const { student, totals, items } of report.students) {
    const { occurrences, attendance } = totals;
    if (!activeStudents.has(student.id) || occurrences.positive === 0) continue;

    const attendanceRecords = attendance.records - attendance.absent_justified;
    const attendanceRate = attendanceRecords ? (attendance.present + attendance.late) / attendanceRecords : null;
    const uniform = uniformRate(items ?? []);
    const score = roundScore(
      occurrences.positive * weights.positive_ra +
      occurrences.negative * weights.negative_ra +
      (attendanceRate ?? 0) * weights.attendance_rate +
      (uniform ?? 0) * weights.uniform_rate,
    );
    if (score <= 0) continue;

    entries.push({
      student: { id: student.id, full_name: student.full_name, classroom_id: classroomId },
      score,
      breakdown: {
        positive_ras: occurrences.positive,
        negative_ras: occurrences.negative,
        attendance_rate: attendanceRate === null ? null : roundScore(attendanceRate),
        uniform_rate: uniform === null ? null : roundScore(uniform),
        progress: 0,
      },
    });
  }

  entries.sort((a, b) => b.score - a.score || a.student.full_name.localeCompare(b.student.full_name, 'pt-BR'));
  const data: RankingEntry[] = [];
  for (const entry of entries.slice(0, criteria.top_n)) {
    const previous = data.at(-1);
    data.push({ ...entry, position: previous?.score === entry.score ? previous.position : data.length + 1 });
  }
  return { kind: 'annual', period, criteria: { ...criteria, weights }, data };
}

export async function fetchClassroomRanking(classroomId: number, schoolYear: number, kind: RankingResponse['kind']) {
  try {
    return await api<RankingResponse>('/ranking', { query: { classroom_id: classroomId, kind } });
  } catch (error) {
    if (kind === 'annual' && error instanceof ApiError && error.status === 422 && error.fieldErrors.kind) {
      return fetchAnnualRankingFromReport(classroomId, schoolYear);
    }
    throw error;
  }
}
