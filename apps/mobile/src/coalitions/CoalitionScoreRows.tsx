import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { CoalitionDetails } from "../home/coalition-data";
import { SkeletonBlock, styles } from "../ui";

export function CoalitionScoreRowsSkeleton() {
  return (
    <View style={{ gap: styles.card.gap }}>
      {[1, 2, 3, 4, 5].map((row) => (
        <View key={row} style={[s.row, { backgroundColor: row % 2 === 1 ? "#eee" : "#fff" }]}>
          <View style={s.content}>
            <SkeletonBlock width={92} height={18} radius={3} />
            <SkeletonBlock width={row % 2 === 1 ? 85 : 112} height={19} radius={3} />
            <SkeletonBlock width="94%" height={18} radius={3} />
            {row % 2 === 0 && <SkeletonBlock width="60%" height={18} radius={3} />}
          </View>
          <SkeletonBlock width={44} height={23} radius={3} />
        </View>
      ))}
    </View>
  );
}

export function CoalitionScoreRows({
  scores,
  color,
}: {
  scores: CoalitionDetails["scores"];
  color: string;
}) {
  const router = useRouter();
  return scores.map((entry, index) => (
    <View key={entry.id} style={[s.row, { backgroundColor: index % 2 === 0 ? "#eee" : "#fff" }]}>
      <View style={s.content}>
        <Text style={styles.muted}>{entry.date}</Text>
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            router.push({ pathname: "/profile/[id]", params: { id: entry.user.login } })
          }
        >
          <Text style={{ color, fontSize: 16, fontWeight: "600" }}>{entry.user.login}</Text>
        </Pressable>
        <Text style={styles.muted}>{entry.reason}</Text>
      </View>
      <Text
        style={{ fontSize: 19, fontWeight: "800", color: entry.positive ? "#57B45C" : "#D8636F" }}
      >
        {entry.score} {entry.positive ? "↑" : "↓"}
      </Text>
    </View>
  ));
}

const s = StyleSheet.create({
  row: { padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  content: { flex: 1, gap: 6 },
});
