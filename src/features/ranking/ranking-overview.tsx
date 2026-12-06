import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorView, Loading } from '@/components/ui/kit';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { RankingResponse } from '@/lib/types';

interface RankingOverviewProps {
  ranking: RankingResponse | null;
  error: Error | null;
  loading: boolean;
  onRetry: () => void;
  onOpenRanking: () => void;
}

export function RankingOverview({ ranking, error, loading, onRetry, onOpenRanking }: RankingOverviewProps) {
  const theme = useTheme();
  const leaders = ranking?.data.slice(0, 3) ?? [];

  return (
    <Card>
      <View style={styles.header}>
        <ThemedText type="heading" accessibilityRole="header">Ranking da turma</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {ranking ? `Acumulado do ano letivo · ${ranking.period.from.slice(0, 4)}` : 'Acumulado do ano letivo'}
        </ThemedText>
      </View>

      {loading || (!ranking && !error) ? (
        <Loading label="Carregando destaques…" />
      ) : error ? (
        <ErrorView error={error} onRetry={onRetry} />
      ) : !leaders.length ? (
        <Empty title="Nenhum destaque neste ano letivo" message="O ranking destaca estudantes com FOs positivos e pontuação acima de zero." />
      ) : (
        <View style={styles.leaders}>
          {leaders.map(({ student, position, score, breakdown }) => {
            const first = position === 1;
            const points = score.toLocaleString('pt-BR');
            const positiveFOs = `${breakdown.positive_ras} ${breakdown.positive_ras === 1 ? 'FO positivo' : 'FOs positivos'}`;
            const attendance = breakdown.attendance_rate === null ? '' : `Presença ${Math.round(breakdown.attendance_rate * 100)}%`;
            const metrics = attendance ? `${positiveFOs} · ${attendance}` : positiveFOs;

            return (
              <View
                key={student.id}
                accessible
                accessibilityLabel={`${position}º lugar. ${student.full_name}. ${points} ${score === 1 ? 'ponto' : 'pontos'}. ${metrics}.`}
                style={[styles.row, first && { backgroundColor: theme.backgroundSelected }]}
              >
                <View style={[styles.position, { backgroundColor: first ? theme.primary : theme.background }]}>
                  <ThemedText type="smallBold" themeColor={first ? 'onPrimary' : 'textSecondary'}>{position}º</ThemedText>
                </View>
                <View style={styles.student}>
                  <ThemedText type="smallBold">{student.full_name}</ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">{metrics}</ThemedText>
                </View>
                <View style={styles.score}>
                  <ThemedText type="smallBold" style={styles.points}>{points}</ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">pts</ThemedText>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <Button label="Ver ranking completo" variant="ghost" onPress={onOpenRanking} />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.one, marginBottom: Spacing.one },
  leaders: { gap: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 12,
    padding: Spacing.two,
  },
  position: {
    minWidth: 36,
    minHeight: 36,
    paddingHorizontal: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two,
  },
  student: { flex: 1, gap: Spacing.half },
  score: { alignItems: 'flex-end' },
  points: { fontVariant: ['tabular-nums'] },
});
