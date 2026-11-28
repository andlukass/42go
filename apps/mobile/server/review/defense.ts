import { TZDate } from "@date-fns/tz";
import { timeZone } from "./agenda.ts";
import { db, reviewCollection } from "./store.ts";

type DefenseSlot = {
  ids: string[];
  begin_at: string;
  end_at: string;
  evaluatorId: number;
};
type DefenseCalendar = { slots: DefenseSlot[]; bookings: DefenseSlot[] };
export const signalRelaySubmission = db.doc(`${reviewCollection}/signal-relay-submission`);
export const defenseCalendar = db.doc(`${reviewCollection}/signal-relay-defenses`);
export class ReviewDefenseError extends Error {}

export async function giveUpReviewProject() {
  return db.runTransaction(async (transaction) => {
    const [submission, calendar] = await Promise.all([
      transaction.get(signalRelaySubmission),
      transaction.get(defenseCalendar),
    ]);
    if (!submission.exists)
      throw new ReviewDefenseError("Finish Signal Relay before giving up the project.");
    if (submission.get("gaveUpAt")) return { saved: true };
    transaction.update(signalRelaySubmission, { gaveUpAt: Date.now(), finalMark: 0 });
    transaction.set(
      defenseCalendar,
      {
        bookings: [],
        cancelledBookings: calendar.get("bookings") ?? [],
      },
      { merge: true },
    );
    return { saved: true };
  });
}

export async function seedReviewDefense(now = new Date()) {
  const today = new TZDate(now.getTime(), timeZone);
  return db.runTransaction(async (transaction) => {
    const saved = (await transaction.get(defenseCalendar)).data() as DefenseCalendar | undefined;
    const slots = (saved?.slots ?? []).filter(
      (slot) => Date.parse(slot.end_at) > now.getTime() - 86400000,
    );
    const bookings = saved?.bookings ?? [];
    for (let day = 0; day < 14; day++) {
      for (const [index, hour] of [10, 14, 16].entries()) {
        const date = new TZDate(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() + day,
          hour,
          timeZone,
        );
        // Each two-hour window offers 30-minute evaluations starting every 15 minutes.
        for (let quarter = 0; quarter <= 6; quarter++) {
          const begin = date.getTime() + quarter * 900000;
          const ids = [String(begin / 900000), String(begin / 900000 + 1)];
          if (begin <= now.getTime() || slots.some((slot) => slot.ids[0] === ids[0])) continue;
          slots.push({
            ids,
            begin_at: new Date(begin).toISOString(),
            end_at: new Date(begin + 1800000).toISOString(),
            evaluatorId: [2, 4, 7][index],
          });
        }
      }
    }
    const calendar = { slots, bookings };
    if (!saved || JSON.stringify(saved.slots) !== JSON.stringify(slots))
      transaction.set(defenseCalendar, calendar, { merge: true });
    return calendar;
  });
}

function isAvailable(slot: DefenseSlot, bookings: DefenseSlot[], now: number) {
  return (
    Date.parse(slot.begin_at) > now &&
    bookings.length < 3 &&
    !bookings.some(
      (booking) =>
        booking.evaluatorId === slot.evaluatorId ||
        (Date.parse(booking.begin_at) < Date.parse(slot.end_at) &&
          Date.parse(booking.end_at) > Date.parse(slot.begin_at)),
    )
  );
}

export async function reviewDefense(start: string, end: string, ids?: string[]) {
  const begin = Date.parse(start);
  const finish = Date.parse(end);
  if (
    !Number.isFinite(begin) ||
    !Number.isFinite(finish) ||
    finish <= begin ||
    finish - begin > 8 * 86400000
  )
    throw new ReviewDefenseError("Choose a valid evaluation week.");
  await seedReviewDefense();
  return db.runTransaction(async (transaction) => {
    const [calendarSnapshot, submission] = await Promise.all([
      transaction.get(defenseCalendar),
      transaction.get(signalRelaySubmission),
    ]);
    if (!submission.exists)
      throw new ReviewDefenseError("Finish Signal Relay before scheduling an evaluation.");
    if (submission.get("gaveUpAt")) throw new ReviewDefenseError("You have given up this project.");
    const calendar = calendarSnapshot.data() as DefenseCalendar;
    const inRange = (slot: DefenseSlot) =>
      Date.parse(slot.begin_at) >= begin && Date.parse(slot.end_at) <= finish;
    if (!ids) {
      return {
        duration: 30,
        choices: calendar.slots
          .filter((slot) => inRange(slot) && isAvailable(slot, calendar.bookings, Date.now()))
          .sort((a, b) => a.begin_at.localeCompare(b.begin_at))
          .map(({ ids, begin_at, end_at }) => ({ ids, begin_at, end_at })),
      };
    }
    const slot = calendar.slots.find((slot) => slot.ids.join(",") === ids.join(","));
    if (!slot || !inRange(slot))
      throw new ReviewDefenseError("This evaluation time is no longer available.");
    if (calendar.bookings.some((booking) => booking.ids.join(",") === ids.join(",")))
      return { saved: true };
    if (!isAvailable(slot, calendar.bookings, Date.now()))
      throw new ReviewDefenseError(
        "This evaluation time is no longer available. Refresh the calendar.",
      );
    transaction.update(defenseCalendar, { bookings: [...calendar.bookings, slot] });
    return { saved: true };
  });
}
