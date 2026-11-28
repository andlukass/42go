import type { ReactNode } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SkeletonBlock, styles } from "../ui";
import { calendarDate, calendarTimeZone } from "./calendarTime";
import { slotTimelineHeight } from "./DaySchedule";
import { weekLabel } from "./weekLabel";

function addDays(day: Date, offset: number) {
  const next = calendarDate(day);
  next.setDate(next.getDate() + offset);
  return next;
}

export function SlotCalendar({
  day,
  onChangeDay,
  action,
  loading = false,
  onTimelineLayout,
  onRefresh,
  refreshing = false,
  children,
}: {
  day: Date;
  onChangeDay: (day: Date) => void;
  action?: { title: string; onPress: () => void; disabled?: boolean };
  loading?: boolean;
  onTimelineLayout: (event: LayoutChangeEvent) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  children: ReactNode;
}) {
  const week = addDays(day, -((day.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const today = calendarDate(Date.now(), calendarTimeZone(day));
  today.setHours(0, 0, 0, 0);
  const isToday = day.toDateString() === today.toDateString();
  return (
    <ScrollView
      style={[styles.card, calendarStyles.calendarCard, { padding: 0 }]}
      contentContainerStyle={{ flexGrow: 1, padding: 12, gap: 12 }}
      alwaysBounceVertical
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#007d80"
          colors={["#007d80"]}
        />
      }
      accessibilityLabel={loading ? "Loading slot calendar" : undefined}
      accessibilityState={{ busy: loading }}
    >
      <View style={calendarStyles.toolbar}>
        <View style={calendarStyles.actions}>
          {loading ? (
            [
              { key: "today", width: 68 },
              { key: "previous", width: 44 },
              { key: "next", width: 44 },
              ...(action ? [{ key: "action", width: 92 }] : []),
            ].map(({ key, width }) => (
              <SkeletonBlock key={key} width={width} height={44} radius={2} />
            ))
          ) : (
            <>
              {[
                { title: "Today", label: "Today", onPress: () => onChangeDay(today) },
                {
                  title: "‹",
                  label: "Previous week",
                  onPress: () => onChangeDay(addDays(day, -7)),
                },
                { title: "›", label: "Next week", onPress: () => onChangeDay(addDays(day, 7)) },
              ].map((item) => (
                <Pressable
                  key={item.label}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  disabled={item.label === "Today" && isToday}
                  accessibilityState={{ disabled: item.label === "Today" && isToday }}
                  onPress={item.onPress}
                  style={[
                    calendarStyles.toolbarButton,
                    item.label === "Today" && calendarStyles.today,
                    item.label === "Today" && isToday && calendarStyles.todayDisabled,
                  ]}
                >
                  <Text
                    style={[
                      calendarStyles.buttonText,
                      item.label === "Today" && calendarStyles.todayText,
                    ]}
                  >
                    {item.title}
                  </Text>
                </Pressable>
              ))}
              {action && (
                <Pressable
                  accessibilityRole="button"
                  disabled={action.disabled}
                  onPress={action.onPress}
                  style={[
                    calendarStyles.toolbarButton,
                    calendarStyles.primary,
                    action.disabled && { opacity: 0.5 },
                  ]}
                >
                  <Text style={calendarStyles.primaryText}>{action.title}</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
        {loading ? (
          <View style={{ alignItems: "center", minHeight: 28, justifyContent: "center" }}>
            <SkeletonBlock width="65%" height={23} radius={4} />
          </View>
        ) : (
          <Text style={calendarStyles.week}>{weekLabel(week, addDays(week, 6))}</Text>
        )}
      </View>
      <View style={calendarStyles.calendarBody}>
        <View style={calendarStyles.dayPicker}>
          {days.map((date) => {
            const selected = date.toDateString() === day.toDateString();
            return loading ? (
              <View key={date.toISOString()} style={calendarStyles.day}>
                <SkeletonBlock width={24} height={10} radius={3} />
                <SkeletonBlock width={18} height={15} radius={3} />
              </View>
            ) : (
              <Pressable
                key={date.toISOString()}
                accessibilityRole="button"
                accessibilityLabel={date.toDateString()}
                accessibilityState={{ selected }}
                onPress={() => onChangeDay(date)}
                style={[calendarStyles.day, selected && calendarStyles.selectedDay]}
              >
                <Text style={[calendarStyles.dayText, selected && calendarStyles.selectedDayText]}>
                  {date.toLocaleDateString("en", { weekday: "short" })}
                </Text>
                <Text
                  style={[calendarStyles.dayNumber, selected && calendarStyles.selectedDayText]}
                >
                  {date.getDate()}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={calendarStyles.calendarBody} onLayout={onTimelineLayout}>
          {children}
        </View>
      </View>
    </ScrollView>
  );
}

const calendarStyles = StyleSheet.create({
  calendarCard: { flex: 1, maxHeight: slotTimelineHeight + 176, padding: 12, gap: 12 },
  calendarBody: { flex: 1 },
  toolbar: { gap: 12 },
  week: { color: "#00babc", fontSize: 23, lineHeight: 28, fontWeight: "600", textAlign: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6 },
  toolbarButton: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 2,
    backgroundColor: "#eee",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: "#777", fontSize: 16, fontWeight: "600" },
  today: { backgroundColor: "#00babc" },
  todayDisabled: { backgroundColor: "#7bd5d7" },
  todayText: { color: "#fff" },
  primary: { backgroundColor: "#00babc" },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  dayPicker: { flexDirection: "row", borderWidth: 1, borderBottomWidth: 0, borderColor: "#ddd" },
  day: {
    flex: 1,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 3,
    borderColor: "transparent",
    gap: 2,
  },
  selectedDay: { backgroundColor: "#e0f6f6", borderColor: "#00babc" },
  dayText: { fontSize: 12, color: "#00a8ab", fontWeight: "700" },
  dayNumber: { fontSize: 15, fontWeight: "700", color: "#00a8ab" },
  selectedDayText: { color: "#007d80" },
});
