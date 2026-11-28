import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Platform, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, type Slot, useIntraQuery, useProfile } from "../src/api";
import { ModalFooter } from "../src/ModalFooter";
import { useSession } from "../src/session";
import { calendarDate, utcISOString } from "../src/slots/calendarTime";
import { DaySchedule, DayScheduleSkeleton, slotTimelineHeight } from "../src/slots/DaySchedule";
import { SlotCalendar } from "../src/slots/SlotCalendar";
import { theme } from "../src/theme";
import { Button, QueryMessage, styles, Toast, useToast } from "../src/ui";

type Choice = { ids: string[]; begin_at: string; end_at: string };
type Availability = { choices: Choice[]; duration: number };
const noop = () => {};

function availabilityBlocks(choices: Choice[]) {
  const blocks: Slot[] = [];
  for (const choice of [...choices].sort((a, b) => a.begin_at.localeCompare(b.begin_at))) {
    const previous = blocks.at(-1);
    if (previous && Date.parse(previous.end_at) >= Date.parse(choice.begin_at)) {
      if (Date.parse(choice.end_at) > Date.parse(previous.end_at)) previous.end_at = choice.end_at;
    } else blocks.push({ id: blocks.length, begin_at: choice.begin_at, end_at: choice.end_at });
  }
  return blocks;
}

export default function ProjectDefense() {
  const { slug, teamId } = useLocalSearchParams<{ slug: string; teamId: string }>();
  const { token } = useSession();
  const profile = useProfile().data;
  const primary = profile?.campus_users?.find((campus) => campus.is_primary)?.campus_id;
  const zone =
    (profile?.campus?.find((campus) => campus.id === primary) ?? profile?.campus?.[0])?.time_zone ??
    "UTC";
  const [offset, setOffset] = useState(0);
  const [timelineHeight, setTimelineHeight] = useState(0);
  const [block, setBlock] = useState<Slot>();
  const [choice, setChoice] = useState<Choice>();
  const day = calendarDate(Date.now(), zone);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + offset);
  const start = calendarDate(day);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = calendarDate(start);
  end.setDate(end.getDate() + 7);
  const valid = /^[a-z0-9_-]+$/i.test(slug ?? "") && /^team-[1-9]\d*$/.test(teamId ?? "");
  const path = valid
    ? `/projects/${slug}/teams/${teamId}/defense?${new URLSearchParams({ start: utcISOString(start), end: utcISOString(end) })}`
    : undefined;
  const query = useIntraQuery<Availability>(path);
  const refreshControl = (
    <RefreshControl
      refreshing={false}
      onRefresh={() => void query.refetch()}
      tintColor={theme.tealText}
      colors={[theme.tealText]}
    />
  );
  const client = useQueryClient();
  const router = useRouter();
  const { toast, showToast, hideToast } = useToast();
  const booking = useMutation({
    mutationFn: async () => {
      if (!token || !path || !choice) throw new Error("Choose an available evaluation time.");
      hideToast();
      return api(token.accessToken, path, undefined, { ids: choice.ids });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["42"] });
      setBlock(undefined);
      setChoice(undefined);
      router.dismissTo({
        pathname: "/project/[slug]",
        params: { slug, view: "mine", notice: "evaluation-subscribed" },
      });
    },
    onError: (error) => {
      showToast(error.message, true);
      void query.refetch();
    },
  });
  const format = (value: string) =>
    calendarDate(Date.parse(value), zone).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  const nextDay = calendarDate(day);
  nextDay.setDate(nextDay.getDate() + 1);
  const dayChoices =
    query.data?.choices.filter(
      (candidate) =>
        Date.parse(candidate.begin_at) >= day.getTime() &&
        Date.parse(candidate.begin_at) < nextDay.getTime(),
    ) ?? [];
  const choices = dayChoices.filter(
    (candidate) =>
      block &&
      Date.parse(candidate.begin_at) >= Date.parse(block.begin_at) &&
      Date.parse(candidate.end_at) <= Date.parse(block.end_at),
  );
  const dayBlocks = availabilityBlocks(dayChoices);
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.screen, { padding: 12 }]}>
      <SlotCalendar
        day={day}
        onChangeDay={(date) => {
          if (booking.isPending) return;
          const today = calendarDate(Date.now(), zone);
          today.setHours(0, 0, 0, 0);
          setOffset(Math.round((date.getTime() - today.getTime()) / 86400000));
        }}
        loading={query.isPending}
        onRefresh={() => void query.refetch()}
        refreshing={false}
        onTimelineLayout={({ nativeEvent }) =>
          setTimelineHeight(
            Math.min(slotTimelineHeight, Math.max(0, Math.floor(nativeEvent.layout.height) - 2)),
          )
        }
      >
        {timelineHeight > 0 &&
          (query.data ? (
            <>
              <DaySchedule
                key={`${day.toISOString()}:${dayBlocks[0]?.begin_at ?? "empty"}`}
                day={day}
                height={timelineHeight}
                refreshControl={refreshControl}
                slots={dayBlocks}
                saving={booking.isPending || query.isRefetching}
                loadingSlotId={booking.isPending ? block?.id : undefined}
                onSelect={noop}
                onDragSelect={noop}
                onInvalidTime={noop}
                onSelectionChange={noop}
                onCancel={noop}
                onSlotPress={(slot) => {
                  setBlock(slot);
                  setChoice(undefined);
                  booking.reset();
                }}
              />
              {!dayChoices.length && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 12,
                    left: 96,
                    right: 12,
                    padding: 12,
                    backgroundColor: "#fff",
                  }}
                >
                  <Text style={styles.muted}>No evaluation times available for this day.</Text>
                </View>
              )}
            </>
          ) : (
            <ScrollView style={{ flex: 1 }} alwaysBounceVertical refreshControl={refreshControl}>
              <QueryMessage
                empty="Could not load the calendar."
                pending={query.isPending}
                error={query.error}
                skeleton={<DayScheduleSkeleton height={timelineHeight} />}
              />
              {query.error && <Button title="Try again" onPress={() => void query.refetch()} />}
            </ScrollView>
          ))}
      </SlotCalendar>
      <Modal
        visible={!!block && !booking.isPending}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (!booking.isPending) setBlock(undefined);
        }}
      >
        <SafeAreaView
          style={{ flex: 1, backgroundColor: "#fff" }}
          edges={Platform.OS === "ios" ? ["left", "right"] : ["top", "left", "right"]}
        >
          <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
            <Text style={{ fontSize: 22, fontWeight: "700" }}>Subscribe to defense</Text>
            <Text>{day.toLocaleDateString("en-US", { dateStyle: "long" })}</Text>
            {choices.map((candidate) => (
              <Pressable
                key={candidate.ids.join(",")}
                accessibilityRole="radio"
                accessibilityState={{
                  checked: choice?.ids.join(",") === candidate.ids.join(","),
                  disabled: booking.isPending,
                }}
                disabled={booking.isPending}
                onPress={() => setChoice(candidate)}
                style={{
                  padding: 16,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor:
                    choice?.ids.join(",") === candidate.ids.join(",") ? "#ddf5f5" : "#fff",
                }}
              >
                <Text>
                  {format(candidate.begin_at)} – {format(candidate.end_at)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <ModalFooter disabled={booking.isPending} onClose={() => setBlock(undefined)}>
            <Button
              title={booking.isPending ? "Subscribing…" : "Subscribe"}
              disabled={!choice || booking.isPending}
              onPress={() => booking.mutate()}
            />
          </ModalFooter>
          {toast && <Toast {...toast} bottom={100} />}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
