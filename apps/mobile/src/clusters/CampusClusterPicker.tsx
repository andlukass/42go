import { useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import type { Campus } from "../api";
import { SearchField } from "../SearchField";
import { demo, useSession } from "../session";
import { theme } from "../theme";
import { styles } from "../ui";
import campusCatalog from "./campuses.json";
import { countryFlag } from "./countryFlag";
import { lisboaMaps, mappedCampusIds, verifiedCampusMaps } from "./maps";

const campusById: Partial<Record<number, Omit<Campus, "id">>> = campusCatalog;
const campuses = mappedCampusIds
  .map((id): Campus => ({ id, ...(campusById[id] ?? { name: `Campus ${id}` }) }))
  .sort((first, second) => first.name.localeCompare(second.name));

function searchKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[-\s]+/g, "");
}

export function CampusClusterPicker({
  selectedCampusId,
  onSelect,
}: {
  selectedCampusId?: number;
  onSelect: (campus: Campus, mapId: number) => void;
}) {
  const { token } = useSession();
  const [search, setSearch] = useState("");
  const query = searchKey(search);
  const matches = campuses.filter(
    ({ id, name }) =>
      (!(demo || token?.review) || id === lisboaMaps[0]?.campus_id) &&
      searchKey(name).includes(query),
  );
  return (
    <View style={s.content}>
      <Text accessibilityRole="header" style={s.title}>
        Choose campus
      </Text>
      <Text style={styles.muted}>Choose a campus to see its available maps.</Text>
      <SearchField
        label="Search campuses"
        placeholder="Search campuses…"
        value={search}
        onChangeText={(value) => {
          setSearch(value);
        }}
        onSubmit={() => Keyboard.dismiss()}
      />
      {matches.map((campus) => (
        <Pressable
          key={campus.id}
          accessibilityRole="button"
          accessibilityLabel={campus.country ? `${campus.name}, ${campus.country}` : campus.name}
          accessibilityState={{ selected: selectedCampusId === campus.id }}
          onPress={() => {
            const first = verifiedCampusMaps(campus.id)[0];
            if (first) onSelect(campus, first.id);
          }}
          style={({ pressed }) => [
            s.option,
            (pressed || selectedCampusId === campus.id) && s.selected,
          ]}
        >
          <Text style={s.name}>
            {[countryFlag(campus.country), campus.name].filter(Boolean).join("  ")}
          </Text>
          <Text accessible={false} style={s.name}>
            ›
          </Text>
        </Pressable>
      ))}
      {!matches.length && (
        <Text style={styles.muted}>No campuses with available maps match your search.</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  content: { gap: 16 },
  title: { fontSize: 22, fontWeight: "700", color: theme.ink, marginBottom: 4 },
  option: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  selected: { backgroundColor: "#e6f8f8", borderColor: theme.tealText },
  name: { color: theme.tealText, fontSize: 16, flexShrink: 1 },
});
