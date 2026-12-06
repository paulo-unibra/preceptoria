import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Empty, ErrorView, Loading, Screen, Segmented, SectionTitle } from '@/components/ui/kit';
import { WorkSelector } from '@/components/work-selector';
import { Spacing } from '@/constants/theme';
import { useClassroomRanking } from '@/features/ranking/use-classroom-ranking';
import { formatDate } from '@/lib/format';
import type { RankingResponse } from '@/lib/types';
import { useWork } from '@/lib/work-context';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

/** RF-03 — destaques do ano letivo e dos períodos recentes, com critérios transparentes. */
export default function RankingScreen() {
  const { classroom, classroomId } = useWork();
  const [kind, setKind] = useState<RankingResponse['kind']>('annual');

  const ranking = useClassroomRanking(classroom, kind);
  const r = ranking.data;

  return (
    <Screen edges={['bottom']} refreshing={ranking.refreshing} onRefresh={classroomId ? ranking.reload : undefined}>
      <WorkSelector showDate={false} />
      {classroomId ? (
        <Segmented value={kind} onChange={setKind} options={[{ value: 'annual', label: 'Geral' }, { value: 'weekly', label: 'Semanal' }, { value: 'biweekly', label: 'Quinzenal' }]} />
      ) : null}

      {ranking.loading ? (
        <Loading />
      ) : ranking.error ? (
        <ErrorView error={ranking.error} onRetry={ranking.reload} />
      ) : r ? (
        <>
          <ThemedText type="caption" themeColor="textSecondary">
            {r.kind === 'annual'
              ? `Acumulado do ano letivo · ${r.period.from.slice(0, 4)}`
              : `${formatDate(r.period.from)} a ${formatDate(r.period.to)}`}
          </ThemedText>

          {!r.data.length ? (
            <Empty title="Nenhum destaque neste período ainda" message="Os destaques aparecem conforme os registros positivos e a frequência da turma." />
          ) : (
            r.data.map((e) => (
              <Card key={e.student.id} tone={e.position === 1 ? 'positive' : undefined}>
                <View style={styles.head}>
                  <View style={styles.pos} accessible accessibilityLabel={`${e.position}º lugar`}>
                    <ThemedText type="smallBold">{e.position}º</ThemedText>
                  </View>
                  <ThemedText type="smallBold" style={styles.flex}>{e.student.full_name}</ThemedText>
                  <ThemedText type="heading">{e.score.toLocaleString('pt-BR')}</ThemedText>
                </View>
                <View style={styles.badges}>
                  <Badge label={`${e.breakdown.positive_ras} ${e.breakdown.positive_ras === 1 ? 'FO positivo' : 'FOs positivos'}`} tone="positive" />
                  <Badge label={`Presença ${pct(e.breakdown.attendance_rate)}`} />
                  <Badge label={`Fardamento ${pct(e.breakdown.uniform_rate)}`} />
                  {e.breakdown.progress > 0 ? <Badge label={`Progresso +${e.breakdown.progress}`} tone="info" /> : null}
                </View>
              </Card>
            ))
          )}

          <SectionTitle>Como a nota é calculada</SectionTitle>
          <Card>
            <ThemedText type="small">• Cada FO positivo: {r.criteria.weights.positive_ra} pt</ThemedText>
            <ThemedText type="small">• Cada FO negativo: {r.criteria.weights.negative_ra} pt</ThemedText>
            <ThemedText type="small">• Presença: até {r.criteria.weights.attendance_rate} pt (proporcional)</ThemedText>
            <ThemedText type="small">• Fardamento e calçado adequados: até {r.criteria.weights.uniform_rate} pt</ThemedText>
            {r.kind !== 'annual' ? (
              <ThemedText type="small">• Progresso em relação ao período anterior: {r.criteria.weights.progress} pt por unidade</ThemedText>
            ) : null}
            <ThemedText type="caption" themeColor="textSecondary">
              Aparecem apenas os {r.criteria.top_n} maiores destaques. Estudantes que não se destacaram não são listados.
            </ThemedText>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  pos: { minWidth: 36, alignItems: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
