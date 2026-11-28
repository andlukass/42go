import { TZDate } from "@date-fns/tz";
import type { PaceProfile } from "../../src/home/profile-progress.ts";
import { timeZone } from "./agenda.ts";
import { db, reviewCollection } from "./store.ts";

const pace = db.doc(`${reviewCollection}/pace`);

export async function reviewPace(now = new Date()): Promise<PaceProfile> {
  const today = new TZDate(+now, timeZone);
  const date = (offset: number) => {
    const day = new TZDate(+today, timeZone);
    day.setDate(day.getDate() + offset);
    return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
  };
  return db.runTransaction(async (transaction) => {
    const saved = await transaction.get(pace);
    if (saved.exists) return saved.data() as PaceProfile;
    const profile: PaceProfile = {
      is_activated: true,
      cursus_begin_date: date(-21),
      deadline: date(41),
      eta_end_of_cursus: date(516),
      probationary_period: false,
      pace: 24,
      milestones: [-8, 41, 90, 154, 244, 364, 516].map((offset, level) => ({
        level,
        deadline: date(offset),
        validated_at: level === 0 ? date(offset) : null,
      })),
    };
    transaction.create(pace, profile);
    return profile;
  });
}
