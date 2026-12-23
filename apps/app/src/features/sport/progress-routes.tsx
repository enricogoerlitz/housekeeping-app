import { useSportColors, useWorkouts } from '@housekeeping/api';
import {
  formatShortDate,
  gradeRows,
  openProjects,
  routeColorLabel,
  routeSessions,
  trainingsText,
  weekdayShort,
  type GradeRow,
  type Id,
} from '@housekeeping/core';
import {
  HoldDot,
  PersonDot,
  Row,
  Section,
  ShareBar,
  Stack,
  Surface,
  Text,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';

import { Columns, PersonName, TableRow, useMoreRows } from './progress-parts';
import { firstName } from './sport-labels';
import { workoutHref } from './sport-links';

const NUMBERS = { fontVariant: ['tabular-nums' as const] };
const FIRST_PROJECTS = 6;
const FIRST_SESSIONS = 8;

const gradeLabel = (row: GradeRow) =>
  row.grade ?? routeColorLabel(row.color) ?? (row.color ? 'Andere Farbe' : 'Ohne Grad');

function topsText(row: GradeRow): string {
  if (row.tops === 0) return 'noch kein Top';
  const tops = `${row.tops} ${row.tops === 1 ? 'Top' : 'Tops'}`;
  return row.flashes > 0 ? `${tops} · ${row.flashes} Flash` : tops;
}

/**
 * Bouldern or Klettern (spec 0233, REQ-007, REQ-008): what goes per grade, the open projects with
 * all their attempts, and the trainings with Routen.
 */
export function RoutesPart(props: {
  sportKey: string;
  shown: Id[];
  named: boolean;
  names: Record<string, string>;
  from: string;
  /** The weeks, above the long list. */
  weeks: ReactNode;
}) {
  const router = useRouter();
  const { isPhone } = useBreakpoint();
  const workouts = useWorkouts();
  const colors = useSportColors();
  const { shown, sportKey, from } = props;
  const many = props.named;
  const people = useMemo(
    () =>
      shown
        .map((memberId) => ({ memberId, rows: gradeRows(workouts, memberId, sportKey, from) }))
        .filter((person) => person.rows.length > 0),
    [workouts, shown, sportKey, from],
  );
  const allProjects = useMemo(
    () =>
      shown
        .flatMap((memberId) =>
          openProjects(workouts, memberId, sportKey, from).map((project) => ({
            ...project,
            memberId,
          })),
        )
        .sort((a, b) => b.last.localeCompare(a.last)),
    [workouts, shown, sportKey, from],
  );
  const allSessions = useMemo(
    () =>
      routeSessions(workouts, shown, from).filter(
        (session) => session.workout.sportKey === sportKey,
      ),
    [workouts, shown, sportKey, from],
  );
  const projects = useMoreRows(allProjects, FIRST_PROJECTS, 'progress-projects-more');
  const sessions = useMoreRows(allSessions, FIRST_SESSIONS, 'progress-route-sessions-more');
  const most = Math.max(1, ...people.flatMap((person) => person.rows.map((row) => row.tops)));
  if (people.length === 0) return <>{props.weeks}</>;
  const padding = isPhone ? 14 : 18;
  return (
    <>
      <Columns weights={[1, 1]}>
        <Section title="Grade" testID="progress-grades">
          <Surface padding={padding}>
            <Stack gap={18}>
              {people.map(({ memberId, rows }) => (
                <Stack key={memberId} gap={6}>
                  {many ? <PersonName memberId={memberId} names={props.names} /> : null}
                  {rows.map((row) => (
                    <View
                      key={row.key}
                      accessible
                      accessibilityLabel={`${gradeLabel(row)}: ${topsText(row)}, ${row.routes} versucht`}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 }}
                      testID={`progress-grade-${memberId}-${row.key}`}
                    >
                      <Row gap={6} align="center" style={{ width: row.grade ? 44 : 92 }}>
                        {row.color ? <HoldDot color={row.color} /> : null}
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {gradeLabel(row)}
                        </Text>
                      </Row>
                      <View style={{ flex: 1 }}>
                        <ShareBar
                          parts={[
                            { key: 'flash', value: row.flashes },
                            { key: 'top', value: row.tops - row.flashes, pale: true },
                          ]}
                          max={most}
                          color={colors[memberId]}
                        />
                      </View>
                      <Text
                        variant="small"
                        color={row.tops === 0 ? 'muted' : 'text'}
                        style={{ width: 126, textAlign: 'right', ...NUMBERS }}
                      >
                        {topsText(row)}
                      </Text>
                    </View>
                  ))}
                </Stack>
              ))}
              <Text variant="small" color="muted">
                Kräftig ist Flash, heller sind Tops mit mehr Versuchen.
              </Text>
            </Stack>
          </Surface>
        </Section>
        <Section title="Offene Projekte" testID="progress-projects">
          <Surface padding={padding}>
            {allProjects.length === 0 ? (
              <Text color="muted">
                Gib einer Route einen Namen oder das Ergebnis „Projekt“ – dann zählen ihre Versuche
                über die Wochen, bis sie geht.
              </Text>
            ) : null}
            {projects.rows.map((project, index) => {
              const person = many ? `${firstName(props.names[project.memberId] ?? '')} · ` : '';
              const tries = `${project.attempts} ${project.attempts === 1 ? 'Versuch' : 'Versuche'}`;
              const text = `${person}${tries} in ${trainingsText(project.trainings)} · seit ${formatShortDate(project.since)}`;
              return (
                <TableRow
                  key={`${project.memberId}:${project.key}`}
                  label={`${project.title}: ${text}, letztes Training öffnen`}
                  first={index === 0}
                  onPress={() => router.push(workoutHref(project.workoutId))}
                  testID={`progress-project-${project.memberId}-${project.key}`}
                >
                  <Stack gap={2}>
                    <Row gap={8} align="center">
                      <HoldDot color={project.color} />
                      <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                        {project.title}
                      </Text>
                    </Row>
                    <Row gap={6} align="center">
                      {many ? <PersonDot color={colors[project.memberId] ?? ''} /> : null}
                      <Text variant="small" color="muted" style={{ flexShrink: 1, ...NUMBERS }}>
                        {text}
                      </Text>
                    </Row>
                  </Stack>
                </TableRow>
              );
            })}
            {projects.more}
          </Surface>
        </Section>
      </Columns>
      {props.weeks}
      <Section title="Trainings" meta={String(allSessions.length)} testID="progress-route-sessions">
        <Surface padding={padding}>
          {sessions.rows.map((session, index) => {
            const date = `${weekdayShort(session.workout.date)} ${formatShortDate(session.workout.date)}`;
            const person = many ? ` · ${firstName(props.names[session.memberId] ?? '')}` : '';
            return (
              <TableRow
                key={session.workout.id}
                label={`${date}${person}: ${session.text}`}
                first={index === 0}
                onPress={() => router.push(workoutHref(session.workout.id))}
                testID={`progress-route-session-${session.workout.id}`}
              >
                <Row gap={8} justify="space-between" align="center">
                  <Row gap={6} align="center">
                    {many ? <PersonDot color={colors[session.memberId] ?? ''} /> : null}
                    <Text color="muted">{`${date}${person}`}</Text>
                  </Row>
                  <Text variant="bodyStrong" style={NUMBERS}>
                    {session.text}
                  </Text>
                </Row>
              </TableRow>
            );
          })}
          {sessions.more}
        </Surface>
      </Section>
    </>
  );
}
