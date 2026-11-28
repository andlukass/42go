import type { Profile } from "../api";

import type { Coalition } from "./coalition-data";

export type {
  Coalition,
  CoalitionDetails,
  CoalitionPerson,
  CoalitionSummary,
} from "./coalition-data";

export function defaultProfileCourse(
  courses: NonNullable<Profile["cursus_users"]>,
  coalitions: ReadonlyMap<number, Coalition>,
) {
  // The Core takes priority once the student has started it.
  return (
    courses.find(({ cursus, level }) => cursus.slug === "42cursus" && level > 0) ??
    courses.find(({ cursus }) => coalitions.has(cursus.id)) ??
    courses[0]
  );
}

function mixHex(base: string, tint: string, amount: number) {
  const channels = [1, 3, 5].map((offset) => {
    const from = Number.parseInt(base.slice(offset, offset + 2), 16);
    const to = Number.parseInt(tint.slice(offset, offset + 2), 16);
    return Math.round(from + (to - from) * amount)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

export function profilePalette(color?: string | null) {
  const hex = color?.trim();
  const accent = hex && /^#[\da-f]{6}$/i.test(hex) ? hex.toLowerCase() : "#a0a9b7";
  return {
    accent,
    background: mixHex("#161c26", accent, 0.33),
    contact: mixHex(accent, "#ffffff", 0.36),
    skeleton: mixHex("#333333", accent, 0.55),
  };
}

export type ProfilePalette = ReturnType<typeof profilePalette>;
