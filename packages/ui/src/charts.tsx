import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';

import { chartDomain, niceMax, tickedLabels, weekBarsLayout } from './chart-layout';
import { personColor } from './person-color';
import { Text } from './primitives';
import { useTheme } from './theme-context';
import { trendLinePoints, type TrendPoint } from './trend-line-layout';

// The charts of Sport's „Fortschritt“ and „Heute“ (spec 0137, Entscheidung 12): plain SVG like
// TrendLine, coloured only by Personenfarben and tokens, hidden from screen readers behind one
// label that says what they show. No tooltips: the table beside them names the values.

const INSET = 6;
const MAX_DOTS = 60;
/** Room of a week label under the bars („KW 43“). */
const LABEL_WIDTH = 48;

/** One person's line or bars: a Personenfarbe key, the accent without one. */
function useSeriesColor() {
  const theme = useTheme();
  return (key: string | undefined) =>
    (key ? personColor(key, theme.mode) : undefined) ?? theme.colors.accent;
}

/** Measures the drawing's width; the SVG needs it in pixels. */
function useWidth(): [number, (width: number) => void] {
  const [width, setWidth] = useState(0);
  return [width, (next) => setWidth(Math.round(next))];
}

export interface LineSeries {
  key: string;
  points: readonly TrendPoint[];
  /** A Personenfarbe key. */
  color?: string;
}

/**
 * Several lines on one axis (AC-030): a line and dots per person, the lowest and highest value on
 * the left, the first and last day below. Under two points in all it draws nothing.
 */
export function LineChart(props: {
  series: readonly LineSeries[];
  labels: { min: string; max: string; start: string; end: string };
  label: string;
  height?: number;
  testID?: string;
}) {
  const theme = useTheme();
  const colorOf = useSeriesColor();
  const [width, setWidth] = useWidth();
  const height = props.height ?? 200;
  const domain = chartDomain(props.series.map((series) => series.points));
  const count = props.series.reduce((sum, series) => sum + series.points.length, 0);
  if (!domain || count < 2) return null;
  const box = { width, height, inset: INSET };
  return (
    <View
      testID={props.testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={props.label}
      style={{ flexDirection: 'row', gap: 8 }}
    >
      <View
        style={{ justifyContent: 'space-between', height }}
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Text variant="small" color="muted">
          {props.labels.max}
        </Text>
        <Text variant="small" color="muted">
          {props.labels.min}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 4 }} importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {width > 0 ? (
            <Svg width={width} height={height}>
              {[INSET, height / 2, height - INSET].map((y) => (
                <Line
                  key={y}
                  x1={0}
                  x2={width}
                  y1={y}
                  y2={y}
                  stroke={theme.colors.border}
                  strokeWidth={1}
                />
              ))}
              {props.series.map((series) => {
                const stroke = colorOf(series.color);
                const placed = trendLinePoints(series.points, box, domain);
                return (
                  <SeriesLine
                    key={series.key}
                    placed={placed}
                    stroke={stroke}
                    ring={theme.colors.surface}
                  />
                );
              })}
            </Svg>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="small" color="muted">
            {props.labels.start}
          </Text>
          <Text variant="small" color="muted">
            {props.labels.end}
          </Text>
        </View>
      </View>
    </View>
  );
}

function SeriesLine(props: { placed: TrendPoint[]; stroke: string; ring: string }) {
  return (
    <>
      {props.placed.length > 1 ? (
        <Polyline
          points={props.placed.map((point) => `${point.x},${point.y}`).join(' ')}
          fill="none"
          stroke={props.stroke}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}
      {props.placed.length <= MAX_DOTS
        ? props.placed.map((point, index) => (
            <Circle
              key={index}
              cx={point.x}
              cy={point.y}
              r={4}
              fill={props.stroke}
              stroke={props.ring}
              strokeWidth={1.5}
            />
          ))
        : null}
    </>
  );
}

export interface BarSeries {
  key: string;
  /** One value per week, oldest first. */
  values: readonly number[];
  color?: string;
}

/**
 * Bars per week, one per person side by side (AC-032): the top of the axis and its half on the
 * left, the weeks below (about eight labels at most). `currentLast`: the last week is still
 * running and shows lighter, as in the design.
 */
export function WeekBars(props: {
  series: readonly BarSeries[];
  /** „KW 43“ … „jetzt“. */
  weeks: readonly string[];
  /** The axis labels: „200“, „2,5 t“. */
  format: (value: number) => string;
  label: string;
  currentLast?: boolean;
  height?: number;
  testID?: string;
}) {
  const theme = useTheme();
  const colorOf = useSeriesColor();
  const [width, setWidth] = useWidth();
  const height = props.height ?? 180;
  const max = niceMax(Math.max(0, ...props.series.flatMap((series) => series.values)));
  const bars =
    width > 0
      ? weekBarsLayout(
          props.series.map((series) => series.values),
          { width, height, max },
        )
      : [];
  const labels = tickedLabels(props.weeks, width > 0 && width < 360 ? 5 : 8);
  const lastWeek = props.weeks.length - 1;
  return (
    <View
      testID={props.testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={props.label}
      style={{ flexDirection: 'row', gap: 8 }}
    >
      <View
        style={{ justifyContent: 'space-between', height }}
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Text variant="small" color="muted">
          {max > 0 ? props.format(max) : ''}
        </Text>
        <Text variant="small" color="muted">
          {max > 0 ? props.format(max / 2) : ''}
        </Text>
        <Text variant="small" color="muted">
          0
        </Text>
      </View>
      <View style={{ flex: 1, gap: 4 }} importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {width > 0 ? (
            <Svg width={width} height={height}>
              {[0.5, height / 2, height - 0.5].map((y) => (
                <Line
                  key={y}
                  x1={0}
                  x2={width}
                  y1={y}
                  y2={y}
                  stroke={theme.colors.border}
                  strokeWidth={1}
                />
              ))}
              {bars
                .filter((bar) => bar.height > 0)
                .map((bar) => (
                  <Rect
                    key={`${bar.series}-${bar.week}`}
                    x={bar.x}
                    y={bar.y}
                    width={bar.width}
                    height={bar.height}
                    rx={Math.min(4, bar.width / 2)}
                    fill={colorOf(props.series[bar.series]?.color)}
                    opacity={props.currentLast && bar.week === lastWeek ? 0.55 : 1}
                  />
                ))}
            </Svg>
          ) : null}
        </View>
        {/* Each label centred under its week, wider than the week when the weeks are narrow. */}
        <View style={{ height: 18 }}>
          {labels.map((label, index) =>
            label ? (
              <Text
                key={index}
                variant="small"
                color="muted"
                numberOfLines={1}
                style={{
                  position: 'absolute',
                  width: LABEL_WIDTH,
                  left: Math.min(
                    Math.max(0, ((index + 0.5) * width) / labels.length - LABEL_WIDTH / 2),
                    Math.max(0, width - LABEL_WIDTH),
                  ),
                  textAlign: 'center',
                }}
              >
                {label}
              </Text>
            ) : null,
          )}
        </View>
      </View>
    </View>
  );
}
