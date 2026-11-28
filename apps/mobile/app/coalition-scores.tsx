import { Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Keyboard, RefreshControl, type ScrollView, Text, View } from "react-native";
import { useIntraQuery } from "../src/api";
import { CoalitionFlag } from "../src/coalitions/CoalitionFlag";
import {
  CoalitionScoreRows,
  CoalitionScoreRowsSkeleton,
} from "../src/coalitions/CoalitionScoreRows";
import { ScoreChart } from "../src/coalitions/ScoreChart";
import type {
  CoalitionScoreHistory,
  CoalitionScores,
  CoalitionSummary,
} from "../src/home/coalition-data";
import { SearchField } from "../src/SearchField";
import { Button, Card, QueryMessage, Screen, SkeletonBlock, styles } from "../src/ui";

export default function CoalitionScoresPage() {
  const { bloc, id } = useLocalSearchParams<{ bloc: string; id?: string }>();
  const [page, setPage] = useState(1);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const scroll = useRef<ScrollView>(null);
  const filters = new URLSearchParams({ "page[number]": String(page) });
  if (search) filters.set("search", search);
  function submitSearch() {
    setSearch(input.trim().slice(0, 200));
    setPage(1);
    Keyboard.dismiss();
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  const valid =
    /^[1-9]\d{0,9}$/.test(bloc ?? "") && (id === undefined || /^[a-z0-9_-]{1,100}$/i.test(id));
  const individual = useIntraQuery<CoalitionScores>(
    valid && id ? `/blocs/${bloc}/coalitions/${id}/scores?${filters}` : undefined,
  );
  const history = useIntraQuery<CoalitionScoreHistory[]>(
    valid && !id ? `/blocs/${bloc}/stats` : undefined,
  );
  const ranking = useIntraQuery<{ items: CoalitionSummary[] }>(
    valid && !id ? `/blocs/${bloc}/coalitions` : undefined,
  );
  const query = id ? individual : history;
  return (
    <Screen
      underHeader
      scrollRef={scroll}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            void query.refetch();
            if (!id) void ranking.refetch();
          }}
        />
      }
    >
      <Stack.Screen
        options={{
          title: id
            ? `Scores${individual.data ? ` · ${individual.data.name}` : ""}`
            : "Score history",
        }}
      />
      {!valid ? (
        <Text style={styles.muted}>Invalid coalition.</Text>
      ) : (
        <>
          {!id && (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-around",
                gap: 4,
                minHeight: 108,
              }}
            >
              {ranking.data ? (
                ranking.data.items.map((item) => (
                  <View key={item.slug} accessible accessibilityLabel={item.name}>
                    <CoalitionFlag emblem={item.emblem} color={item.color} />
                  </View>
                ))
              ) : ranking.isPending ? (
                [1, 2, 3, 4].map((item) => (
                  <SkeletonBlock key={item} width={72} height={108} radius={0} />
                ))
              ) : (
                <Button
                  title="Reload emblems"
                  variant="secondary"
                  onPress={() => void ranking.refetch()}
                />
              )}
            </View>
          )}
          {!id && !query.data && (
            <QueryMessage
              pending={query.isPending}
              error={query.error}
              empty="No scores available."
              skeleton={
                <View style={styles.card}>
                  <SkeletonBlock width="60%" height={24} />
                  <SkeletonBlock width="100%" height={280} />
                  {[1, 2, 3, 4].map((row) => (
                    <SkeletonBlock key={row} width="100%" height={44} />
                  ))}
                </View>
              }
            />
          )}
          {!id && query.error && <Button title="Try again" onPress={() => void query.refetch()} />}
          {!id && history.data && (
            <Card title="Score historics">
              <ScoreChart series={history.data} />
            </Card>
          )}
          {id && (
            <Card title={individual.data ? `Scores for ${individual.data.name}` : "Scores"}>
              {individual.data ? (
                <Text style={styles.muted}>{individual.data.period}</Text>
              ) : individual.isPending ? (
                <SkeletonBlock width="78%" height={18} radius={3} />
              ) : null}
              <SearchField
                label="Search scores by reason or user"
                placeholder="Reason or user"
                value={input}
                onChangeText={setInput}
                onSubmit={submitSearch}
              />
              {!individual.data ? (
                <QueryMessage
                  pending={individual.isPending}
                  error={individual.error}
                  empty="No scores to show."
                  skeleton={<CoalitionScoreRowsSkeleton />}
                />
              ) : (
                <>
                  {individual.data.scores.length ? (
                    <CoalitionScoreRows
                      scores={individual.data.scores}
                      color={individual.data.color}
                    />
                  ) : (
                    <Text style={styles.muted}>No scores to show.</Text>
                  )}
                  {individual.data.pagination && (
                    <Text style={[styles.muted, { textAlign: "center" }]}>
                      Displaying entries{" "}
                      <Text style={{ fontWeight: "700" }}>
                        {individual.data.pagination.from}–{individual.data.pagination.to}
                      </Text>{" "}
                      of{" "}
                      <Text style={{ fontWeight: "700" }}>{individual.data.pagination.total}</Text>{" "}
                      in total
                    </Text>
                  )}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <Button
                      title="Previous"
                      variant="secondary"
                      disabled={page === 1 || individual.isFetching}
                      onPress={() => {
                        setPage((value) => value - 1);
                        scroll.current?.scrollTo({ y: 0, animated: false });
                      }}
                    />
                    <Button
                      title="Next"
                      variant="secondary"
                      disabled={!individual.data?.hasMore || individual.isFetching}
                      onPress={() => {
                        setPage((value) => value + 1);
                        scroll.current?.scrollTo({ y: 0, animated: false });
                      }}
                    />
                  </View>
                </>
              )}
              {individual.error && (
                <Button title="Try again" onPress={() => void individual.refetch()} />
              )}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
