import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Fragment, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useIntraQuery, useSearchPhoto } from "../src/api";
import { CoalitionFlag } from "../src/coalitions/CoalitionFlag";
import { CoalitionScoreRows } from "../src/coalitions/CoalitionScoreRows";
import type { CoalitionDetails, CoalitionPerson, CoalitionSummary } from "../src/home/coalition";
import { theme } from "../src/theme";
import { Button, Card, QueryMessage, Screen, SkeletonBlock, styles } from "../src/ui";

function Person({ person, color }: { person: CoalitionPerson; color: string }) {
  const router = useRouter();
  const photo = useSearchPhoto(person.photo ?? undefined);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: "/profile/[id]", params: { id: person.login } })}
      style={s.person}
    >
      <View style={s.photo}>
        {photo.data ? (
          <Image source={{ uri: photo.data }} style={s.photo} />
        ) : (
          <Text style={{ color }}>{person.login.slice(0, 2).toUpperCase()}</Text>
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[s.personName, { color }]}>{person.name}</Text>
        {person.name !== person.login && <Text style={styles.muted}>{person.login}</Text>}
      </View>
      {!!person.score && <Text style={[s.points, { color }]}>{person.score}</Text>}
    </Pressable>
  );
}
function Skeleton({ list }: { list: boolean }) {
  return (
    <>
      {[1, 2, 3].slice(0, list ? 3 : 1).map((id) => (
        <View key={id} style={styles.card}>
          <SkeletonBlock width="100%" height={140} radius={4} />
          <SkeletonBlock width={72} height={108} radius={0} />
          <SkeletonBlock width="70%" height={28} />
          {!list && (
            <View style={{ alignSelf: "center" }}>
              <SkeletonBlock width={150} height={44} radius={2} />
            </View>
          )}
          {!list ? (
            <View style={s.summaryRow}>
              <View style={s.summaryColumn}>
                <SkeletonBlock width="55%" height={20} />
                <SkeletonBlock width="90%" height={44} />
              </View>
              <View style={s.summaryColumn}>
                <SkeletonBlock width="65%" height={20} />
                <View style={s.person}>
                  <SkeletonBlock width={44} height={44} radius={22} />
                  <SkeletonBlock width="45%" height={22} />
                </View>
              </View>
            </View>
          ) : (
            <>
              <SkeletonBlock width="45%" height={44} />
              <View style={s.summaryRow}>
                {[1, 2].map((column) => (
                  <View key={column} style={s.summaryColumn}>
                    <SkeletonBlock width="70%" height={20} />
                    <View style={s.person}>
                      <SkeletonBlock width={44} height={44} radius={22} />
                      <SkeletonBlock width="45%" height={22} />
                    </View>
                  </View>
                ))}
              </View>
              <SkeletonBlock width="65%" height={20} />
              <SkeletonBlock width={40} height={23} />
            </>
          )}
        </View>
      ))}
      {!list &&
        [1, 2].map((id) => (
          <View key={id} style={styles.card}>
            <SkeletonBlock width="80%" height={20} />
            {id === 1 && (
              <View style={s.tabs}>
                <SkeletonBlock width={60} height={44} />
                <SkeletonBlock width={120} height={44} />
              </View>
            )}
            {[1, 2, 3, 4, 5].map((row) => (
              <View key={row} style={s.person}>
                <SkeletonBlock width={44} height={44} radius={22} />
                <SkeletonBlock width="60%" height={18} />
              </View>
            ))}
          </View>
        ))}
    </>
  );
}

export default function CoalitionPage() {
  const { bloc, id } = useLocalSearchParams<{ bloc: string; id?: string }>();
  const router = useRouter();
  const [period, setPeriod] = useState<"Week" | "Tournament">("Week");
  const valid =
    /^[1-9]\d{0,9}$/.test(bloc ?? "") && (id === undefined || /^[a-z0-9_-]{1,100}$/i.test(id));
  const list = id === undefined;
  const query = useIntraQuery<CoalitionDetails | { end: string; items: CoalitionSummary[] }>(
    valid ? `/blocs/${bloc}/coalitions${id ? `/${id}` : ""}` : undefined,
  );
  const data = query.data && "weekly" in query.data ? query.data : undefined;
  const ranking = query.data && "items" in query.data ? query.data : undefined;
  function cover(item: Pick<CoalitionDetails, "name" | "color" | "cover" | "emblem">) {
    return (
      <View style={[s.cover, { backgroundColor: item.color }]}>
        {item.cover && (
          <Image source={{ uri: item.cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
        )}
        <View style={s.flag}>
          <CoalitionFlag emblem={item.emblem} color={item.color} />
        </View>
      </View>
    );
  }
  return (
    <Screen
      underHeader
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
      }
    >
      <Stack.Screen options={{ title: list ? "Coalitions" : (data?.name ?? "Coalition") }} />
      {!valid ? (
        <Text style={styles.muted}>Invalid coalition.</Text>
      ) : !query.data ? (
        <>
          <QueryMessage
            pending={query.isPending}
            error={query.error}
            empty="No coalition data available."
            skeleton={<Skeleton list={list} />}
          />
          {query.error && <Button title="Try again" onPress={() => void query.refetch()} />}
        </>
      ) : null}
      {ranking && (
        <>
          {!!ranking.end && <Text style={s.heading}>{ranking.end.toUpperCase()}</Text>}
          {ranking.items.map((item) => (
            <View key={item.slug} style={[styles.card, s.hero]}>
              <Pressable
                accessibilityRole="link"
                onPress={() =>
                  router.push({ pathname: "/coalition", params: { bloc, id: item.slug } })
                }
              >
                {cover(item)}
                <Text
                  accessibilityRole="header"
                  style={[s.name, s.listName, { color: item.color }]}
                >
                  {item.name.toUpperCase()}
                </Text>
                <Text style={[s.total, { color: item.color }]}>{item.score}</Text>
              </Pressable>
              {!!item.bonus && <Text style={[s.bonus, { color: item.color }]}>{item.bonus}</Text>}
              <View style={s.inset}>
                <View style={s.summaryRow}>
                  <View style={s.summaryColumn}>
                    <Text style={s.heading}>MASTER</Text>
                    {item.master && <Person person={item.master} color={item.color} />}
                  </View>
                  <View style={s.summaryColumn}>
                    <Text style={s.heading}>TOP SCORER</Text>
                    {item.topScorer && <Person person={item.topScorer} color={item.color} />}
                  </View>
                </View>
                <Text style={s.heading}>MANUAL POINTS GIVEN</Text>
                <Text style={[s.points, { color: item.color }]}>{item.manualPoints}</Text>
              </View>
            </View>
          ))}
        </>
      )}
      {data && (
        <>
          <View style={[styles.card, s.hero]}>
            {cover(data)}
            <View style={s.inset}>
              <Text accessibilityRole="header" style={[s.name, { color: data.color }]}>
                {data.name.toUpperCase()}
              </Text>
              <Button
                title="All coalitions"
                style={[s.allCoalitions, { backgroundColor: data.color }]}
                onPress={() => router.push({ pathname: "/coalition", params: { bloc } })}
              />
              <View style={s.summaryRow}>
                <View style={s.summaryColumn}>
                  <Text style={s.heading}>SCORE</Text>
                  <View style={s.summaryValue}>
                    <Text style={[s.total, s.summaryScore, { color: data.color }]}>
                      {data.score}
                    </Text>
                  </View>
                </View>
                <View style={s.summaryColumn}>
                  <Text style={s.heading}>MASTER</Text>
                  {data.master && <Person person={data.master} color={data.color} />}
                </View>
              </View>
            </View>
          </View>
          <Card title="Top contributors">
            <View
              accessibilityRole="tablist"
              accessibilityLabel="Contributor period"
              style={s.tabs}
            >
              {(["Week", "Tournament"] as const).map((label) => (
                <Pressable
                  key={label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: period === label }}
                  onPress={() => setPeriod(label)}
                  style={({ pressed }) => [
                    s.tab,
                    period === label && s.activeTab,
                    pressed && { opacity: 0.65 },
                  ]}
                >
                  <Text style={[s.tabText, period === label && s.activeTabText]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {(period === "Week" ? data.weekly : data.tournament).length ? (
              (period === "Week" ? data.weekly : data.tournament).map((person) => (
                <Person key={person.login} person={person} color={data.color} />
              ))
            ) : (
              <Text style={styles.muted}>No contributors to show.</Text>
            )}
          </Card>
          <Card title="Last scores">
            {data.scores.length ? (
              <CoalitionScoreRows scores={data.scores} color={data.color} />
            ) : (
              <Text style={styles.muted}>No scores to show.</Text>
            )}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              {data.links.map((link, index) => (
                <Fragment key={link.path}>
                  {index > 0 && (
                    <Text accessible={false} style={s.personName}>
                      /
                    </Text>
                  )}
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={link.label}
                    onPress={() =>
                      router.push({
                        pathname: "/coalition-scores",
                        params: {
                          bloc,
                          ...(link.path.includes("/coalitions/")
                            ? { id: link.path.split("/")[4] }
                            : {}),
                        },
                      })
                    }
                    style={{ minHeight: 44, justifyContent: "center" }}
                  >
                    <Text style={[s.personName, { color: data.color }]}>{link.label}</Text>
                  </Pressable>
                </Fragment>
              ))}
            </View>
          </Card>
        </>
      )}
    </Screen>
  );
}
const s = StyleSheet.create({
  hero: { padding: 0, gap: 0, overflow: "hidden" },
  cover: { height: 140 },
  flag: { position: "absolute", left: 24, top: 0 },
  name: {
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
  },
  listName: { marginTop: 16, marginHorizontal: 16 },
  inset: { padding: 16, gap: 16 },
  allCoalitions: { alignSelf: "center", minHeight: 44, borderRadius: 2 },
  summaryRow: { flexDirection: "row", gap: 20, alignItems: "flex-start" },
  summaryColumn: { flex: 1, minWidth: 0, gap: 16 },
  summaryValue: { minHeight: 64, justifyContent: "center" },
  summaryScore: { padding: 0, textAlign: "left" },
  heading: {
    color: "#353c4c",
    fontWeight: "800",
    fontSize: 17,
    borderTopWidth: 4,
    borderColor: "#353c4c",
    alignSelf: "flex-start",
    paddingTop: 12,
  },
  total: { fontSize: 32, fontWeight: "800", textAlign: "center", padding: 12 },
  bonus: { textAlign: "center", fontWeight: "700" },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64 },
  photo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#eee",
    justifyContent: "center",
    alignItems: "center",
  },
  personName: { fontSize: 16, fontWeight: "600" },
  points: { fontSize: 19, fontWeight: "800" },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  tab: {
    minHeight: 44,
    justifyContent: "center",
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  activeTab: { borderBottomColor: theme.tealText },
  tabText: { fontSize: 16, fontWeight: "800", color: theme.ink, textTransform: "uppercase" },
  activeTabText: { color: theme.tealText },
});
