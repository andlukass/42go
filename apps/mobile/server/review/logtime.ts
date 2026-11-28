import { randomInt } from "node:crypto";
import { TZDate } from "@date-fns/tz";
import type { Location } from "../../src/api.js";
import type { AttendanceSummary } from "../../src/home/profile-progress.ts";
import { timeZone } from "./agenda.ts";
import { db, reviewCollection } from "./store.ts";

function logtimeFor(userId: number) {
  return userId === 1
    ? db.doc(`${reviewCollection}/logtime`)
    : db.doc(`${reviewCollection}/student-${userId}-logtime`);
}
type Days = Record<string, Location[]>;

export async function reviewAttendance(
  userId: number,
  now = new Date(),
): Promise<AttendanceSummary> {
  await fillReviewLogtime(userId, now);
  const sessions = Object.values(
    ((await logtimeFor(userId).get()).get("days") ?? {}) as Days,
  ).flat();
  const monday = new TZDate(+now, timeZone);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return {
    weeks: [4, 3, 2, 1].map((offset) => {
      const start = new TZDate(+monday, timeZone);
      start.setDate(start.getDate() - offset * 7);
      const end = new TZDate(+start, timeZone);
      end.setDate(end.getDate() + 7);
      const seconds = Math.floor(
        sessions.reduce(
          (total, session) =>
            total +
            Math.max(
              0,
              Math.min(+end, Date.parse(session.end_at ?? now.toISOString())) -
                Math.max(+start, Date.parse(session.begin_at)),
            ),
          0,
        ) / 1000,
      );
      return { at: dayKey(start), total: `PT${seconds}S` };
    }),
  };
}

function dayKey(day: Date) {
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

export async function fillReviewLogtime(userId: number, now = new Date()) {
  const logtime = logtimeFor(userId);
  const today = new TZDate(now.getTime(), timeZone);
  await db.runTransaction(async (transaction) => {
    const saved = (await transaction.get(logtime)).get("days") as Days | undefined;
    const first = new TZDate(today.getFullYear(), today.getMonth() - 3, 1, timeZone);
    const oldest = Object.keys(saved ?? {}).sort()[0];
    if (oldest && oldest < dayKey(first)) {
      const [year, month, date] = oldest.split("-").map(Number);
      first.setFullYear(year, month - 1, date);
    }
    const missing: Days = {};
    for (const day = first; dayKey(day) <= dayKey(today); day.setDate(day.getDate() + 1)) {
      const key = dayKey(day);
      if (saved && Object.hasOwn(saved, key)) continue;
      const weekend = day.getDay() === 0 || day.getDay() === 6;
      const start = new TZDate(+day, timeZone);
      start.setHours(randomInt(8, 11), randomInt(4) * 15);
      const end = Math.min(+now, +start + randomInt(8, 29) * 15 * 60_000);
      missing[key] =
        end - +start < 30 * 60_000 || randomInt(100) < (weekend ? 75 : 15)
          ? []
          : [
              {
                id: +start,
                begin_at: new Date(+start).toISOString(),
                end_at: new Date(end).toISOString(),
              },
            ];
    }
    if (Object.keys(missing).length) transaction.set(logtime, { days: missing }, { merge: true });
  });
}

export async function readReviewLogtime(userId: number, query: URLSearchParams) {
  const [start, end] = (query.get("range[begin_at]") ?? "").split(",").map(Date.parse);
  const page = Number(query.get("page[number]") ?? 1);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isSafeInteger(page) || page < 1)
    return [];
  const days = (await logtimeFor(userId).get()).get("days") as Days | undefined;
  return Object.values(days ?? {})
    .flat()
    .filter(({ begin_at }) => Date.parse(begin_at) >= start && Date.parse(begin_at) < end)
    .sort((a, b) => a.begin_at.localeCompare(b.begin_at))
    .slice((page - 1) * 100, page * 100);
}
