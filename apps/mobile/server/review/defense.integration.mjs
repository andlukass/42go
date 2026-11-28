import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";

// Keep this test's mutations separate from the account used in the simulator.
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
process.env.REVIEW_FIREBASE_PROJECT = "demo-42go-defense-test";
process.env.REVIEW_USERNAME = "test";
process.env.REVIEW_PASSWORD = "123456";
process.env._42GO_SESSION_SECRET = randomBytes(32).toString("hex");
const { db, reviewCollection, reviewSessions } = await import("./store.ts");
const { authenticateReview, discardReviewSession, handleReview } = await import("./server.ts");
const { defenseCalendar, seedReviewDefense } = await import("./defense.ts");
const { profileProgress, attendanceHours } = await import("../../src/home/profile-progress.ts");

test("review evaluation bookings persist, survive login and reject unavailable choices", async () => {
  await db.recursiveDelete(db.collection(reviewCollection));
  const server = createServer((req, res) => void handleReview(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const login = () =>
    authenticateReview(new URLSearchParams({ username: "test", password: "123456" }));
  let token = await login();
  async function request(path, body) {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token.accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const range = new URLSearchParams({
    start: start.toISOString(),
    end: new Date(+start + 7 * 86400000).toISOString(),
  });
  const path = `/api/projects/signal-relay/teams/team-102/defense?${range}`;
  try {
    const coalition = (await request("/api/users/1/coalitions?cursus=42cursus")).body;
    assert.deepEqual(coalition, [
      {
        id: 515,
        name: "Code Alliance",
        color: "#148c70",
        image_url: "https://cdn.intra.42.fr/coalition/image/515/Code_Alliance.svg",
        cover_url: "https://cdn.intra.42.fr/coalition/cover/515/code_alliance__1_.png",
      },
    ]);
    assert.deepEqual((await request("/api/users/1/coalitions?cursus=c-piscine")).body, []);
    assert.deepEqual(
      (await db.doc(`${reviewCollection}/catalog`).get()).get("coalition"),
      coalition[0],
    );
    const pace = (await request("/api/users/1/pace")).body;
    const progress = profileProgress(pace, Date.now());
    assert.ok(progress.deadline > Date.now());
    assert.ok(progress.eta > progress.deadline);
    assert.equal(progress.duration, 49);
    assert.equal(pace.milestones.length, 7);
    assert.ok(pace.milestones[0].validated_at);
    assert.deepEqual((await db.doc(`${reviewCollection}/pace`).get()).data(), pace);
    const attendance = (await request("/api/users/1/attendance")).body;
    assert.equal(attendance.weeks.length, 4);
    assert.ok(attendance.weeks.every((week) => attendanceHours(week.total) >= 0));
    const week = attendance.weeks[0];
    const begin = new Date(`${week.at}T00:00:00Z`);
    const logtimeRange = new URLSearchParams({
      "range[begin_at]": `${begin.toISOString()},${new Date(+begin + 7 * 86400000).toISOString()}`,
    });
    const logtime = (await request(`/api/users/1/locations?${logtimeRange}`)).body;
    assert.equal(
      Math.round(attendanceHours(week.total) * 3600),
      Math.floor(
        logtime.reduce(
          (sum, entry) => sum + Date.parse(entry.end_at) - Date.parse(entry.begin_at),
          0,
        ) / 1000,
      ),
    );
    const giveUpPath = "/api/projects/signal-relay/teams/team-102/give_up";
    assert.equal((await request(giveUpPath, {})).status, 409);
    assert.equal((await request(path)).status, 409);
    assert.equal(
      (await request("/api/projects/signal-relay/teams/team-102/finish", {})).status,
      200,
    );
    let overview = (await request("/api/projects/signal-relay/personal")).body;
    assert.equal(overview.teams[0].canScheduleDefense, true);
    assert.equal(overview.teams[0].canGiveUp, true);
    assert.equal(overview.teams[0].id, "team-102");
    const available = await request(path);
    assert.equal(available.status, 200);
    assert.equal(available.body.duration, 30);
    assert.ok(available.body.choices.length >= 100);
    const firstWindow = available.body.choices
      .filter((slot) => Date.parse(slot.begin_at) >= +start + 86400000)
      .slice(0, 7);
    assert.equal(Date.parse(firstWindow[6].end_at) - Date.parse(firstWindow[0].begin_at), 7200000);
    assert.ok(
      firstWindow.every(
        (slot, index) =>
          Date.parse(slot.begin_at) - Date.parse(firstWindow[0].begin_at) === index * 900000,
      ),
    );
    const choice = available.body.choices[0];
    assert.equal(Date.parse(choice.end_at) - Date.parse(choice.begin_at), 1800000);
    assert.ok(Date.parse(choice.begin_at) > Date.now());
    assert.equal((await request(path, { ids: ["999", "1000"] })).status, 409);
    assert.equal((await request(path, { ids: [] })).status, 400);
    assert.equal(
      (await request(path.replace("/team-102/", "/team-103/"), { ids: choice.ids })).status,
      404,
    );
    const concurrent = await Promise.all([
      request(path, { ids: choice.ids }),
      request(path, { ids: choice.ids }),
    ]);
    assert.ok(concurrent.every((response) => response.status === 200));
    let saved = (await defenseCalendar.get()).data();
    assert.equal(saved.bookings.length, 1);
    assert.deepEqual(saved.bookings[0].ids, choice.ids);
    const sameEvaluator = saved.slots.find(
      (slot) =>
        slot.evaluatorId === saved.bookings[0].evaluatorId &&
        slot.ids[0] !== choice.ids[0] &&
        Date.parse(slot.begin_at) > Date.now() &&
        Date.parse(slot.end_at) <= Date.parse(range.get("end")),
    );
    assert.equal((await request(path, { ids: sameEvaluator.ids })).status, 409);
    await seedReviewDefense(new Date(Date.now() + 86400000));
    assert.deepEqual((await defenseCalendar.get()).get("bookings"), saved.bookings);
    await discardReviewSession(token.accessToken);
    token = await login();
    assert.deepEqual((await request("/api/users/1/pace")).body, pace);
    const pending = (await request("/api/me/evaluations")).body;
    assert.equal(pending.length, 1);
    assert.equal(pending[0].begin_at, choice.begin_at);
    assert.equal(pending[0].project_name, "Signal Relay");
    assert.ok(pending[0].user);
    overview = (await request("/api/projects/signal-relay/personal")).body;
    assert.match(overview.teams[0].evaluationNotice, new RegExp(pending[0].user));
    assert.ok(!(await request(path)).body.choices.some((slot) => slot.ids[0] === choice.ids[0]));
    for (let index = 0; index < 2; index++) {
      const next = (await request(path)).body.choices[0];
      assert.ok(next);
      assert.equal((await request(path, { ids: next.ids })).status, 200);
    }
    saved = (await defenseCalendar.get()).data();
    assert.equal(saved.bookings.length, 3);
    assert.equal(new Set(saved.bookings.map((booking) => booking.evaluatorId)).size, 3);
    assert.deepEqual((await request(path)).body.choices, []);
    assert.equal(
      (await request("/api/projects/signal-relay/personal")).body.teams[0].canScheduleDefense,
      false,
    );
    assert.equal((await request(giveUpPath, {})).status, 200);
    assert.equal((await request(giveUpPath, {})).status, 200);
    assert.equal((await request(path)).status, 409);
    assert.equal((await request(path, { ids: choice.ids })).status, 409);
    assert.deepEqual((await request("/api/me/evaluations")).body, []);
    assert.deepEqual((await defenseCalendar.get()).get("bookings"), []);
    assert.equal((await defenseCalendar.get()).get("cancelledBookings").length, 3);
    await discardReviewSession(token.accessToken);
    token = await login();
    overview = (await request("/api/projects/signal-relay/personal")).body;
    assert.equal(overview.teams[0].mark, "0");
    assert.equal(overview.teams[0].closed, true);
    assert.equal(overview.teams[0].canGiveUp, false);
    assert.equal(overview.teams[0].canFinish, false);
    assert.equal(overview.teams[0].canScheduleDefense, false);
    const profile = (await request("/api/me")).body;
    const project = profile.projects_users.find((entry) => entry.project.id === 102);
    assert.equal(project.final_mark, 0);
    assert.equal(project["validated?"], false);
    assert.equal((await defenseCalendar.get()).get("cancelledBookings").length, 3);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await db.recursiveDelete(db.collection(reviewCollection));
    await db.recursiveDelete(db.collection(reviewSessions));
    await db.terminate();
  }
});
