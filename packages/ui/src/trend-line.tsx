import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { personColor } from './person-color';
import { Text } from './primitives';
import { useTheme } from './theme-context';
import { trendLinePoints, type TrendPoint } from './trend-line-layout';

/** Dots stop at this many points; beyond it the line alone reads better. */
const MAX_DOTS = 60;
const INSET = 6;

/**
 * A value over time as one line (spec 0133, REQ-004, Entscheidung 14): the person's colour (or the
 * accent), a dot per point, the lowest and highest value on the left and the first and last day
 * below. No axis grid, no zoom. The drawing is hidden from screen readers; `label` says what it
 * shows. Under two points it draws nothing.
 */
export function TrendLine(props: {
  points: readonly TrendPoint[];
  /** „83“, „81,9“, „1.10.“, „5.12.“ */
  labels: { min: string; max: string; start: string; end: string };
  /** What a screen reader hears, e.g. „Gewicht von 83 auf 81,9 kg, 1.10. bis 5.12.“. */
  label: string;
  /** A Personenfarbe key; the accent without one. */
  color?: string;
  height?: number;
  testID?: string;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const height = props.height ?? 140;
  if (props.points.length < 2) return null;
  const stroke =
    (props.color ? personColor(props.color, theme.mode) : undefined) ?? theme.colors.accent;
  const placed = width > 0 ? trendLinePoints(props.points, { width, height, inset: INSET }) : [];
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
        <View
          style={{ height }}
          onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
        >
          {width > 0 ? (
            <Svg width={width} height={height}>
              <Line
                x1={0}
                x2={width}
                y1={height - 0.5}
                y2={height - 0.5}
                stroke={theme.colors.border}
                strokeWidth={1}
              />
              <Polyline
                points={placed.map((point) => `${point.x},${point.y}`).join(' ')}
                fill="none"
                stroke={stroke}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {placed.length <= MAX_DOTS
                ? placed.map((point, index) => (
                    <Circle
                      key={index}
                      cx={point.x}
                      cy={point.y}
                      r={3.5}
                      fill={stroke}
                      stroke={theme.colors.surface}
                      strokeWidth={1.5}
                    />
                  ))
                : null}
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
