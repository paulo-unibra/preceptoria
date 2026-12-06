import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { useCanWrite } from "@/components/domain";
import { ThemedText } from "@/components/themed-text";
import {
  Button,
  Card,
  ErrorView,
  Loading,
  Screen,
  SectionTitle,
  StatTile,
} from "@/components/ui/kit";
import { WorkSelector } from "@/components/work-selector";
import { Spacing } from "@/constants/theme";
import { RankingOverview } from "@/features/ranking/ranking-overview";
import { useClassroomRanking } from "@/features/ranking/use-classroom-ranking";
import { useAsync } from "@/hooks/use-async";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { firstName, ROLE_LABELS } from "@/lib/format";
import type { ClassroomReport } from "@/lib/types";
import { useWork } from "@/lib/work-context";

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canWrite = useCanWrite();
  const { classroom, classroomId } = useWork();
  const ranking = useClassroomRanking(classroom);

  const summary = useAsync(
    () => api<ClassroomReport>(`/reports/classrooms/${classroomId}`),
    [classroomId],
    { enabled: !!classroomId, reloadOnFocus: true },
  );

  const t = summary.data?.classroom.id === classroomId ? summary.data.totals : null;

  return (
    <Screen
      refreshing={summary.refreshing || ranking.refreshing}
      onRefresh={classroomId ? () => void Promise.all([summary.reload(), ranking.reload()]) : undefined}
    >
      <View style={styles.header}>
        <Image
          source={require("@/assets/images/splash-icon.png")}
          style={styles.logo}
          contentFit="contain"
          accessibilityLabel="Logo"
        />
        <View style={styles.flex}>
          <ThemedText type="heading">
            Olá, {firstName(user?.full_name ?? "")}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {user ? ROLE_LABELS[user.role] : ""}
          </ThemedText>
        </View>
      </View>

      <WorkSelector showDate={false} />

      {classroomId ? <SectionTitle>Resumo da turma</SectionTitle> : null}

      {!classroomId ? null : summary.loading ? (
        <Loading />
      ) : summary.error ? (
        <ErrorView error={summary.error} onRetry={summary.reload} />
      ) : t ? (
        <>
          <View style={styles.tiles}>
            <StatTile
              label="Faltas"
              value={t.attendance.absent}
              tone={t.attendance.absent ? "negative" : "neutral"}
            />
            <StatTile
              label="Atrasos"
              value={t.attendance.late}
              tone={t.attendance.late ? "warning" : "neutral"}
            />
            <StatTile
              label="FOs positivos"
              value={t.occurrences.positive}
              tone="positive"
            />
            <StatTile
              label="FOs negativos"
              value={t.occurrences.negative}
              tone={t.occurrences.negative ? "negative" : "neutral"}
            />
            <StatTile label="Eventos" value={t.notifications.total} />
            <StatTile
              label="Fardamento inadequado"
              value={t.uniform.uniform_inadequate}
              tone={t.uniform.uniform_inadequate ? "warning" : "neutral"}
            />
          </View>

          <ThemedText type="small" themeColor="textSecondary">
            Registros de frequência: {t.attendance.records} · Checklists de fardamento: {t.uniform.records}
          </ThemedText>

          {t.occurrences.needs_review > 0 ? (
            <Card tone="warning">
              <ThemedText type="smallBold">
                Registros para conferência: {t.occurrences.needs_review}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Há FOs com divergência ou possível duplicidade. Nada foi apagado
                ou alterado automaticamente.
              </ThemedText>
              <Button
                label="Ver na aba FOs"
                variant="secondary"
                small
                onPress={() => router.push("/ocorrencias")}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      {classroomId ? (
        <RankingOverview
          ranking={ranking.data}
          error={ranking.error}
          loading={ranking.loading}
          onRetry={ranking.reload}
          onOpenRanking={() => router.push("/ranking")}
        />
      ) : null}

      <SectionTitle>Atalhos</SectionTitle>
      <View style={styles.actions}>
        {canWrite ? (
          <Button label="Checklist" onPress={() => router.push("/rotina")} />
        ) : null}
        <Button
          label="Estudantes"
          variant="secondary"
          onPress={() => router.push("/lista-estudantes")}
        />
        {classroomId ? (
          <Button
            label="Registros do dia"
            variant="secondary"
            onPress={() => router.push("/dashboard-dia")}
          />
        ) : null}
        {canWrite ? (
          <Button
            label="Novo FO"
            variant="secondary"
            onPress={() => router.push("/ocorrencia/nova")}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: Spacing.three },
  logo: { width: 56, height: 52 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.two },
  actions: { gap: Spacing.two },
});
