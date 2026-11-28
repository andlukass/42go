import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import type { CoalitionScoreHistory } from "../home/coalition-data";
import { styles } from "../ui";
import { scoreAt, scoreBounds } from "./chart";

const left = 64,
  right = 620,
  top = 16,
  bottom = 420;
const dateLabel = (time: number) =>
  new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function ScoreChart({ series }: { series: CoalitionScoreHistory[] }) {
  const [selected, setSelected] = useState<number>();
  const [hidden, setHidden] = useState<string[]>([]);
  const [width, setWidth] = useState(1);
  const chart = useMemo(() => {
    const bounds = scoreBounds(series);
    if (!bounds) return null;
    const x = (time: number) =>
      left + ((time - bounds.start) / (bounds.end - bounds.start)) * (right - left);
    const y = (score: number) =>
      bottom - ((score - bounds.min) / (bounds.max - bounds.min)) * (bottom - top);
    return {
      ...bounds,
      x,
      y,
      lines: series.map((item) => ({
        ...item,
        path: item.data
          .map(([time, score], i) => `${i ? "L" : "M"}${x(time).toFixed(2)},${y(score).toFixed(2)}`)
          .join(" "),
      })),
    };
  }, [series]);
  if (!chart) return <Text style={styles.muted}>No score history available.</Text>;
  const time = Math.max(chart.start, Math.min(selected ?? chart.end, chart.end));
  const ticks = Array.from(
    { length: Math.round((chart.max - chart.min) / chart.step) + 1 },
    (_, i) => chart.min + i * chart.step,
  );
  return (
    <>
      <Text style={styles.muted}>Tap the chart to inspect a date.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Score history chart. Tap to inspect scores by date."
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onPress={(event) => {
          const position = Math.max(
            0,
            Math.min(1, ((event.nativeEvent.locationX / width) * 640 - left) / (right - left)),
          );
          setSelected(chart.start + position * (chart.end - chart.start));
        }}
      >
        <Svg width="100%" height={width * 0.75} viewBox="0 0 640 480">
          {ticks.map((score) => (
            <ViewTick key={score} score={score} y={chart.y(score)} />
          ))}
          {[0, 1, 2, 3].map((i) => {
            const value = chart.start + (i / 3) * (chart.end - chart.start);
            return (
              <SvgText
                key={i}
                x={chart.x(value)}
                y={460}
                textAnchor={i === 0 ? "start" : i === 3 ? "end" : "middle"}
                fill="#666"
                fontSize={22}
              >
                {dateLabel(value)}
              </SvgText>
            );
          })}
          {chart.lines
            .filter((line) => !hidden.includes(line.name))
            .map((line) => (
              <Path key={line.name} d={line.path} stroke={line.color} strokeWidth={3} fill="none" />
            ))}
          {selected !== undefined && (
            <Line
              x1={chart.x(time)}
              x2={chart.x(time)}
              y1={top}
              y2={bottom}
              stroke="#888"
              strokeDasharray="4 4"
            />
          )}
          {selected !== undefined &&
            chart.lines
              .filter((line) => !hidden.includes(line.name))
              .map((line) => {
                const point = scoreAt(line.data, time);
                return (
                  point && (
                    <Circle
                      key={line.name}
                      cx={chart.x(point[0])}
                      cy={chart.y(point[1])}
                      r={5}
                      fill={line.color}
                      stroke="#fff"
                      strokeWidth={2}
                    />
                  )
                );
              })}
        </Svg>
      </Pressable>
      <Text style={[styles.muted, { textAlign: "center" }]}>
        {new Date(time).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </Text>
      {series.map((item) => (
        <Pressable
          key={item.name}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !hidden.includes(item.name) }}
          accessibilityLabel={`${item.name}, ${scoreAt(item.data, time)?.[1].toLocaleString("en-GB") ?? "No data"} points`}
          onPress={() =>
            setHidden((values) =>
              values.includes(item.name)
                ? values.filter((name) => name !== item.name)
                : [...values, item.name],
            )
          }
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 44,
            opacity: hidden.includes(item.name) ? 0.4 : 1,
          }}
        >
          <View style={{ width: 20, height: 4, backgroundColor: item.color }} />
          <Text style={{ flex: 1, fontWeight: "700", color: item.color }}>{item.name}</Text>
          <Text style={{ color: item.color, fontWeight: "700" }}>
            {scoreAt(item.data, time)?.[1].toLocaleString("en-GB") ?? "—"}
          </Text>
        </Pressable>
      ))}
    </>
  );
}

function ViewTick({ score, y }: { score: number; y: number }) {
  return (
    <>
      <Line x1={left} x2={right} y1={y} y2={y} stroke="#ddd" />
      <SvgText x={left - 8} y={y + 6} textAnchor="end" fill="#666" fontSize={22}>
        {Math.abs(score) >= 1000 ? `${score / 1000}k` : score}
      </SvgText>
    </>
  );
}
