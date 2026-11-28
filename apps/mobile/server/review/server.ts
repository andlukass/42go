import { randomBytes, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { json } from "@42go/portal-server/http";
import { hashSessionToken } from "@42go/portal-server/session-crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import type {
  CompletedEvaluation,
  EvaluationPoint,
  PendingEvaluation,
  Profile,
  Slot,
} from "../../src/api.js";
import type { Workstation } from "../../src/clusters/maps.js";
import type { MarkedProject } from "../../src/home/marks.js";
import type { OfficialProjectOverview } from "../../src/projects/overview.js";
import type { Token } from "../../src/session-token.js";
import { reviewAgenda, timeZone } from "./agenda.ts";
import {
  defenseCalendar,
  giveUpReviewProject,
  ReviewDefenseError,
  reviewDefense,
  signalRelaySubmission,
} from "./defense.ts";
import { fillReviewLogtime, readReviewLogtime, reviewAttendance } from "./logtime.ts";
import { reviewPace } from "./progress.ts";
import { catalog, type ReviewFixtures, type ReviewProject, seedCatalog } from "./seed.ts";
import { db, reviewCollection, reviewSessions } from "./store.ts";

const localReview =
  process.env.FUNCTIONS_EMULATOR === "true" || !!process.env.FIRESTORE_EMULATOR_HOST;
const REVIEW_USERNAME = process.env.REVIEW_USERNAME ?? (localReview ? "test" : "");
const REVIEW_PASSWORD = process.env.REVIEW_PASSWORD ?? (localReview ? "123456" : "");
if (!REVIEW_USERNAME || !REVIEW_PASSWORD) throw new Error("Configure the review credentials.");
const userId = 1;
const reviewAccountPortrait = "test";
const campus = { id: 38, name: "Lisboa", time_zone: timeZone };
const slotsDoc = db.doc(`${reviewCollection}/slots`);
function sessionDoc(key: string) {
  return db.collection(reviewSessions).doc(hashSessionToken(key, "review"));
}
const discard = async (key: string) => {
  await sessionDoc(key).delete();
};
export const discardReviewSession = discard;
export async function authenticateReview(body: URLSearchParams): Promise<Token | null> {
  if (body.get("username")?.trim() !== REVIEW_USERNAME || body.get("password") !== REVIEW_PASSWORD)
    return null;
  await seedCatalog();
  await Promise.all([reviewAgenda(), fillReviewLogtime(userId)]);
  const accessToken = `portal_${randomBytes(32).toString("hex")}`;
  const token = { accessToken, expiresAt: Date.now() + 86_400_000, review: true };
  await sessionDoc(accessToken).create({ expiresAt: token.expiresAt });
  return token;
}
export async function isReviewSession(req: IncomingMessage) {
  const key = req.headers.authorization?.match(/^Bearer (portal_[a-f0-9]{64})$/)?.[1];
  return !!key && ((await sessionDoc(key).get()).get("expiresAt") ?? 0) > Date.now();
}
class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readBody(req: IncomingMessage) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw new RequestError(415, "Use JSON for this request.");
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8192) throw new RequestError(413, "Request too large.");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new RequestError(400, "Invalid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new RequestError(400, "Invalid request.");
  return body as Record<string, unknown>;
}

async function changeSlot(req: IncomingMessage, cancel: boolean) {
  const { slot } = await readBody(req);
  if (!slot || typeof slot !== "object" || !("user_id" in slot) || slot.user_id !== userId)
    throw new RequestError(403, "You can only manage your own slots.");
  const begin =
    "begin_at" in slot && typeof slot.begin_at === "string" ? Date.parse(slot.begin_at) : NaN;
  const end = "end_at" in slot && typeof slot.end_at === "string" ? Date.parse(slot.end_at) : NaN;
  const duration = (end - begin) / 60000;
  const now = Date.now();
  if (
    !Number.isFinite(begin) ||
    !Number.isFinite(end) ||
    end <= now ||
    (!cancel &&
      (begin <= now ||
        end > now + 14 * 86_400_000 ||
        begin % 900_000 !== 0 ||
        duration % 15 !== 0 ||
        duration < 30 ||
        duration > 480))
  )
    throw new RequestError(
      400,
      "Choose a future interval of 30 minutes to 8 hours within the next 14 days.",
    );

  const begin_at = new Date(begin).toISOString();
  const end_at = new Date(end).toISOString();
  return db.runTransaction(async (transaction) => {
    const saved = ((await transaction.get(slotsDoc)).get("items") ?? []) as Slot[];
    if (cancel) {
      const next = saved.filter((item) => item.begin_at !== begin_at || item.end_at !== end_at);
      if (next.length !== saved.length) transaction.set(slotsDoc, { items: next });
      return { saved: true };
    }
    const existing = saved.find((item) => item.begin_at === begin_at && item.end_at === end_at);
    if (existing) return existing;
    if (saved.some((item) => Date.parse(item.begin_at) < end && Date.parse(item.end_at) > begin))
      throw new RequestError(409, "This interval overlaps an existing slot.");
    const recent = saved.filter((item) => Date.parse(item.end_at) > now - 30 * 86_400_000);
    if (recent.length >= 500) throw new RequestError(409, "Review slot limit reached.");
    let id = randomInt(1, 2 ** 40);
    while (recent.some((item) => item.id === id)) id = randomInt(1, 2 ** 40);
    const created = { id, begin_at, end_at, scale_team_id: null };
    transaction.set(slotsDoc, { items: [...recent, created] });
    return created;
  });
}

function toProject(project: ReviewProject) {
  const { id, name, slug, xp, hours, state, description } = project;
  return {
    id,
    name,
    slug,
    difficulty: xp,
    xp,
    duration: `${hours} hours`,
    recommendation:
      state === "available"
        ? "Recommended"
        : state === "unavailable"
          ? "Forbidden"
          : "Not recommended",
    registration:
      state === "done" ? "finished" : state === "in_progress" ? "In progress" : "Not registered",
    ...(state === "done" ? { result: "100%", resultSuccess: true } : {}),
    project_sessions: [
      {
        id,
        campus_id: campus.id,
        cursus_id: 21,
        solo: true,
        description,
        estimate_time: `${hours} hours`,
      },
    ],
  };
}

const emptyLists =
  /^\/(?:achievements_users|blocs|campus\/38\/achievements|users\/\d+\/(?:coalitions|scale_teams))$/;

const portraitBucket = process.env.REVIEW_PORTRAITS_BUCKET;
const photos = new Map<string, Promise<string>>();

function portraitSource(login: string) {
  return `review-portrait-v1:${login}`;
}

async function portrait(login: string, size: "small" | "full") {
  const file = `${size}/${login}.jpg`;
  let pending = photos.get(file);
  if (!pending) {
    const local = new URL(`./portraits/${file}`, import.meta.url);
    if (portraitBucket && !getApps().length) initializeApp();
    const bytes = portraitBucket
      ? getStorage()
          .bucket(portraitBucket)
          .file(`review-portraits-v1/${file}`)
          .download()
          .then(([data]) => data)
          .catch(() => readFile(local))
      : readFile(local);
    pending = bytes.then((value) => `data:image/jpeg;base64,${value.toString("base64")}`);
    photos.set(file, pending);
  }
  try {
    return await pending;
  } catch (error) {
    photos.delete(file);
    throw error;
  }
}

async function readApi(path: string, query: URLSearchParams) {
  if (path === "/users/1/coalitions") {
    if (query.has("cursus") && query.get("cursus") !== "42cursus") return [];
    await seedCatalog();
    return [(await catalog.get()).get("coalition")];
  }
  if (path === "/me/events") return reviewAgenda();
  if (path === "/me/slots") {
    const [begin, end] = (query.get("range[begin_at]") ?? "").split(",").map(Date.parse);
    if (!Number.isFinite(begin) || !Number.isFinite(end) || end <= begin)
      throw new RequestError(400, "Choose a valid calendar week.");
    const slots = ((await slotsDoc.get()).get("items") ?? []) as Slot[];
    return slots
      .filter((slot) => Date.parse(slot.begin_at) < end && Date.parse(slot.end_at) > begin)
      .sort((a, b) => a.begin_at.localeCompare(b.begin_at));
  }
  if (emptyLists.test(path)) return [];
  if (path === "/users/1/pace") return reviewPace();
  const attendance = /^\/users\/([1-9]\d*)\/attendance$/.exec(path);
  if (attendance && Number(attendance[1]) <= 11) return reviewAttendance(Number(attendance[1]));
  if (/^\/users\/\d+\/(?:alumnization|pace|attendance)$/.test(path)) return null;
  if (path === "/campus") return [campus];
  const [catalogData, submission, defenses] = await Promise.all([
    catalog.get(),
    signalRelaySubmission.get(),
    defenseCalendar.get(),
  ]);
  const bookings = (defenses.get("bookings") ?? []) as {
    ids: string[];
    begin_at: string;
    end_at: string;
    evaluatorId: number;
  }[];
  const signalRelaySubmitted = submission.exists;
  const signalRelayGivenUp = !!submission.get("gaveUpAt");
  const { projects, students, evaluations } = catalogData.data() as ReviewFixtures & {
    projects: ReviewProject[];
  };
  if (path === "/me/evaluations") {
    return bookings
      .filter((booking) => Date.parse(booking.end_at) > Date.now())
      .sort((a, b) => a.begin_at.localeCompare(b.begin_at))
      .map(
        (booking) =>
          ({
            id: Number(booking.ids[0]),
            user: students.find((student) => student.id === booking.evaluatorId)?.login ?? null,
            kind: "evaluated",
            project_name: "Signal Relay",
            begin_at: booking.begin_at,
          }) satisfies PendingEvaluation,
      );
  }
  const projectDetails = (project: ReviewProject) => ({
    ...toProject(project),
    ...(project.slug === "signal-relay" && signalRelaySubmitted
      ? signalRelayGivenUp
        ? { registration: "finished", result: "0%", resultSuccess: false }
        : { registration: "Waiting for evaluation" }
      : {}),
  });
  const reviewSeats = [
    "c1r1s2",
    "c1r1s3",
    "c1r2s6",
    "c1r3s1",
    "c1r3s7",
    "c1r4s4",
    "c1r4s5",
    "c1r5s2",
    "c1r5s8",
    "c1r6s5",
  ];
  const seatedStudents = students.map((student, index) => ({
    ...student,
    location: reviewSeats[index],
  }));
  if (path === `/campus/${campus.id}/locations` && query.get("filter[active]") === "true") {
    return seatedStudents.map(({ id, login, location }) => ({
      id,
      host: location,
      end_at: null,
      user: { id, login, image: { versions: { small: portraitSource(login) } } },
    })) satisfies Workstation[];
  }
  const login = REVIEW_USERNAME?.toLowerCase() ?? "test";
  const people = [
    { id: userId, login, displayname: "Test Student", level: 3.7, location: undefined },
    ...seatedStudents,
  ];
  const locations = /^\/users\/(\d+)\/locations$/.exec(path);
  if (locations && people.some(({ id }) => id === Number(locations[1])))
    return readReviewLogtime(Number(locations[1]), query);
  function pointHistory(id: number): EvaluationPoint[] {
    let total = 5;
    return evaluations
      .filter((entry) => entry.student === id || entry.evaluator === id)
      .map((entry) => {
        const earns = entry.evaluator === id;
        return {
          id: entry.id * 2 + Number(earns),
          scale_team_id: entry.id,
          reason: earns ? "Earning after defense" : "Defense planification",
          sum: earns ? 1 : -1,
          created_at: new Date(
            Date.parse(entry.begin_at) + (earns ? 30 : -60) * 60_000,
          ).toISOString(),
        };
      })
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
      .map((entry) => {
        total += entry.sum;
        return { ...entry, total };
      })
      .reverse();
  }

  const history = /^\/users\/(\d+)\/correction_point_historics$/.exec(path);
  if (history) return pointHistory(Number(history[1]));
  const quests = /^\/users\/(\d+)\/quests_users$/.exec(path);
  if (quests) {
    const id = Number(quests[1]);
    return evaluations
      .filter((entry) => entry.student === id)
      .sort((a, b) => b.begin_at.localeCompare(a.begin_at))
      .flatMap((entry) => {
        const project = projects.find(({ id }) => id === entry.project);
        if (!project) return [];
        return [
          {
            id: entry.id,
            validated_at: entry.begin_at,
            end_at: null,
            quest: { name: project.name, description: `Pass the evaluation for ${project.name}.` },
          },
        ];
      });
  }
  const marks = /^\/users\/(\d+)\/marks$/.exec(path);
  if (marks) {
    const student = students.find(({ id }) => id === Number(marks[1]));
    if (!student || ![null, "21"].includes(query.get("cursus_id"))) return [];
    return projects
      .filter(({ id }) => student.completedProjectIds.includes(id))
      .map(
        ({ id, name, slug }) =>
          ({
            projects_user_id: id,
            project_name: name,
            project_slug: slug,
            occurrence: 1,
            final_mark:
              evaluations.find((entry) => entry.student === student.id && entry.project === id)
                ?.mark ?? 100,
            is_validated: true,
            last_event_date:
              evaluations.find((entry) => entry.student === student.id && entry.project === id)
                ?.begin_at ?? student.completedAt,
            teams: [],
            children: [],
          }) satisfies MarkedProject,
      );
  }
  const person = people.find(
    ({ id, login }) =>
      path === `/users/${id}` ||
      path === `/users/by-login/${encodeURIComponent(login)}` ||
      (id === userId && path === "/me"),
  );
  if (person) {
    if (person.id !== userId) await fillReviewLogtime(person.id);
    const peer = students.find(({ id }) => id === person.id);
    const source = portraitSource(person.id === userId ? reviewAccountPortrait : person.login);
    return {
      ...person,
      image: { link: `${source}:full`, versions: { small: source } },
      email: `${person.login}@example.test`,
      wallet: 240,
      correction_point: pointHistory(person.id)[0]?.total ?? 5,
      campus: [campus],
      cursus_users: [
        {
          level: person.level,
          grade: "Cadet",
          cursus: { id: 21, name: "42cursus", slug: "42cursus" },
        },
      ],
      projects_users: projects
        .filter(({ id, state }) =>
          peer
            ? peer.completedProjectIds.includes(id)
            : state === "done" || state === "in_progress",
        )
        .map(({ id, name, slug, state }) => {
          const givenUp = !peer && id === 102 && signalRelayGivenUp;
          const marked = !!peer || state === "done" || givenUp;
          const finalMark =
            evaluations.find((entry) => entry.student === person.id && entry.project === id)
              ?.mark ?? 100;
          return {
            id,
            status: marked
              ? "finished"
              : id === 102 && signalRelaySubmitted
                ? "waiting_for_correction"
                : state,
            marked,
            ...(marked ? { "validated?": !givenUp, final_mark: givenUp ? 0 : finalMark } : {}),
            project: { id, name, slug },
          };
        }),
    } satisfies Profile;
  }
  if (path === "/search") {
    const search = (query.get("query") ?? "").toLowerCase();
    return {
      users: people
        .filter(
          ({ login, displayname }) =>
            login.includes(search) || displayname.toLowerCase().includes(search),
        )
        .map(({ login, id }) => ({
          login,
          cdn_uri: portraitSource(id === userId ? reviewAccountPortrait : login),
        })),
      projects: projects
        .filter(({ name }) => name.toLowerCase().includes(search))
        .map(projectDetails),
    };
  }
  const corrector = /^\/users\/(\d+)\/scale_teams\/as_corrector$/.exec(path);
  const detail = /^\/scale_teams\/(\d+)$/.exec(path);
  if (corrector || detail) {
    const matches = evaluations
      .filter((entry) =>
        corrector ? entry.evaluator === Number(corrector[1]) : entry.id === Number(detail?.[1]),
      )
      .sort((a, b) => b.begin_at.localeCompare(a.begin_at))
      .flatMap((entry) => {
        const evaluator = people.find(({ id }) => id === entry.evaluator);
        const student = people.find(({ id }) => id === entry.student);
        const project = projects.find(({ id }) => id === entry.project);
        if (!evaluator || !student || !project) return [];
        const participant = { id: student.id, login: student.login, leader: true };
        return [
          {
            id: entry.id,
            begin_at: entry.begin_at,
            filled_at: new Date(Date.parse(entry.begin_at) + 30 * 60_000).toISOString(),
            scale: { name: project.name },
            flag: { name: "ok", positive: true },
            corrector: { id: evaluator.id, login: evaluator.login },
            correcteds: [participant],
            team: {
              name: `${student.login}'s group`,
              project_id: project.id,
              users: [participant],
            },
            final_mark: entry.mark,
            comment: entry.comment,
            feedbacks: [{ id: entry.id, comment: entry.feedback, rating: entry.rating }],
          } satisfies CompletedEvaluation,
        ];
      });
    if (corrector) return Number(query.get("page[number]") ?? "1") === 1 ? matches : [];
    if (matches[0]) return matches[0];
    throw new RequestError(404, "Evaluation not found.");
  }
  if (path === "/holy-graph") {
    if (query.has("cursus_id") && query.get("cursus_id") !== "21")
      throw new RequestError(400, "This course is unavailable in the review environment.");
    return {
      courses: [{ id: 21, label: "42cursus" }],
      cursusId: 21,
      variant: "default",
      rings: [153, 287].map((radius) => ({ x: 360, y: 360, radius, state: "" })),
      nodes: projects.map(({ id, name, slug, x, y, description, hours }) => ({
        id,
        name,
        slug,
        x,
        y,
        description,
        kind: "project",
        duration: `${hours} hours`,
      })),
      states: projects.map(({ id, state }) => ({
        id,
        state: id === 102 && signalRelayGivenUp ? "fail" : state,
      })),
      edges: [],
    };
  }
  if (path === "/me/project-list") {
    const search = (query.get("search") ?? "").toLowerCase();
    const items = projects
      .filter(
        ({ name, state }) =>
          name.toLowerCase().includes(search) &&
          (!query.has("recommended") || state === "available"),
      )
      .map(projectDetails);
    switch (query.get("sort")) {
      case "name":
        items.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "xp":
        items.sort((a, b) => b.xp - a.xp);
        break;
      case "duration":
        items.sort((a, b) => parseInt(a.duration, 10) - parseInt(b.duration, 10));
        break;
      case "recommendation":
        items.sort(
          (a, b) =>
            Number(b.recommendation === "Recommended") - Number(a.recommendation === "Recommended"),
        );
        break;
      case "registration":
        items.sort((a, b) => a.registration.localeCompare(b.registration));
        break;
      case "recent":
        items.reverse();
        break;
    }
    return {
      items: query.has("cursus") && query.get("cursus") !== "42cursus" ? [] : items,
      hasMore: false,
    };
  }
  const match = /^\/projects\/([a-z0-9-]+)(?:\/(overview|personal|registrations\/\d+))?$/.exec(
    path,
  );
  const project =
    match && projects.find(({ slug, id }) => slug === match[1] || String(id) === match[1]);
  if (project) {
    const submitted = project.slug === "signal-relay" && signalRelaySubmitted;
    const givenUp = project.slug === "signal-relay" && signalRelayGivenUp;
    const details = projectDetails(project);
    if (!match[2]) return details;
    const registered = project.state === "in_progress" || project.state === "done";
    const personal = match[2] === "personal" || match[2].startsWith("registrations/");
    const teams =
      personal && registered
        ? [
            {
              id: `team-${project.id}`,
              name: "test's group",
              canFinish:
                project.slug === "signal-relay" && project.state === "in_progress" && !submitted,
              canGiveUp: submitted && !givenUp,
              canScheduleDefense: submitted && !givenUp && bookings.length < 3,
              ...(submitted && !givenUp
                ? {
                    evaluationSummary: "Peer evaluations 0/3",
                    evaluationNotice: bookings.length
                      ? bookings
                          .map((booking) => {
                            const evaluator = students.find(
                              (student) => student.id === booking.evaluatorId,
                            );
                            const date = new Date(booking.begin_at).toLocaleString("en-GB", {
                              timeZone,
                              dateStyle: "medium",
                              timeStyle: "short",
                              hour12: true,
                            });
                            return `Evaluation with ${evaluator?.login ?? "a peer"} on ${date}.`;
                          })
                          .join("\n")
                      : "Subscribe to a defense to schedule your evaluation.",
                  }
                : {}),
              closed: project.state === "done" || givenUp,
              mark: givenUp ? "0" : project.state === "done" ? "100" : "",
              success: project.state === "done",
              timeline: givenUp
                ? "You gave up this project. Your group received a grade of 0."
                : submitted
                  ? "This team is waiting for evaluation."
                  : "This team is locked.",
              repository: `git@repositories.example.test:test/${project.slug}.git`,
              progress: [
                { label: "Registered", complete: true },
                { label: "Submitted", complete: project.state === "done" || submitted },
                { label: "Evaluated", complete: project.state === "done" || givenUp },
              ],
              evaluations: [],
            },
          ]
        : undefined;
    return {
      name: personal && registered ? `test's ${project.name}` : project.name,
      status: details.registration,
      ...(teams ? { teams } : {}),
      ...(!personal && registered ? { personalSlug: project.slug } : {}),
      metadata: `${details.duration} · ${details.xp} XP`,
      description: project.description,
      keywords: ["Programming"],
      skills: ["Problem solving"],
      requirements: projects
        .filter(({ id }) => (project.prerequisites as readonly number[]).includes(id))
        .map(({ name }) => name),
      attachments: [],
      registrations: [],
      registrationsError: null,
      statistics: null,
      statisticsError: null,
    } satisfies OfficialProjectOverview;
  }
  throw new RequestError(404, "This resource is unavailable in the review environment.");
}

export async function handleReview(req: IncomingMessage, res: ServerResponse) {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    if (req.method === "GET" && path === "/health")
      return json(res, 200, { service: "42go-review" });
    if (req.headers.origin || req.headers["sec-fetch-site"])
      throw new RequestError(403, "Native app requests only.");
    const key = req.headers.authorization?.slice(7) ?? "";
    const expiresAt =
      req.headers.authorization?.startsWith("Bearer ") && /^portal_[a-f0-9]{64}$/.test(key)
        ? (await sessionDoc(key).get()).get("expiresAt")
        : undefined;
    if (typeof expiresAt !== "number" || expiresAt <= Date.now())
      throw new RequestError(401, "Sign in to the review account.");
    const session: Token = { accessToken: key, expiresAt, review: true };
    if (req.method === "POST" && path === "/session/restore") return json(res, 200, session);
    if (req.method === "POST" && path === "/session/logout") {
      await discard(key);
      return json(res, 200, { signedOut: true });
    }
    if (req.method === "GET" && (path === "/avatar" || path === "/search-photo")) {
      const students = (await catalog.get()).get("students") as ReviewFixtures["students"];
      const source = url.searchParams.get("source");
      const size = path === "/avatar" ? url.searchParams.get("size") : "small";
      const person = [{ id: userId, login: reviewAccountPortrait }, ...students].find(
        ({ id, login }) =>
          path === "/avatar"
            ? String(id) === url.searchParams.get("userId")
            : source === portraitSource(login),
      );
      if (!person || (size !== "small" && size !== "full"))
        throw new RequestError(404, "Photo not found.");
      const uri = await portrait(person.login, size);
      return json(
        res,
        200,
        path === "/avatar" ? { uri, userId: person.id, size } : { uri, source },
      );
    }
    if (
      path === "/api/projects/signal-relay/teams/team-102/defense" &&
      ["GET", "POST"].includes(req.method ?? "")
    ) {
      let ids: string[] | undefined;
      if (req.method === "POST") {
        const body = await readBody(req);
        if (
          !Array.isArray(body.ids) ||
          body.ids.length !== 2 ||
          !body.ids.every((id) => typeof id === "string" && /^[1-9]\d*$/.test(id))
        )
          throw new RequestError(400, "Choose a valid evaluation time.");
        ids = body.ids;
      }
      return json(
        res,
        200,
        await reviewDefense(
          url.searchParams.get("start") ?? "",
          url.searchParams.get("end") ?? "",
          ids,
        ),
      );
    }
    if (req.method === "POST" && path === "/api/projects/signal-relay/teams/team-102/give_up")
      return json(res, 200, await giveUpReviewProject());
    if (req.method === "GET" && path.startsWith("/api/"))
      return json(res, 200, await readApi(path.slice(4), url.searchParams));
    if (req.method === "POST" && ["/api/slots", "/api/slots/cancel"].includes(path))
      return json(res, 200, await changeSlot(req, path.endsWith("/cancel")));
    if (req.method === "POST" && path === "/api/projects/signal-relay/teams/team-102/finish") {
      await db.runTransaction(async (transaction) => {
        if (!(await transaction.get(signalRelaySubmission)).exists)
          transaction.create(signalRelaySubmission, { submittedAt: Date.now() });
      });
      return json(res, 200, { saved: true });
    }
    const registration = /^\/api\/events\/(\d+)\/subscription$/.exec(path);
    if (req.method === "POST" && registration) {
      const { action } = await readBody(req);
      if (action !== "subscribe" && action !== "unsubscribe")
        throw new RequestError(400, "Invalid event action.");
      const items = await reviewAgenda({ id: Number(registration[1]), name: action });
      if (!items) throw new RequestError(409, "This event can no longer be changed.");
      return json(res, 200, { saved: true });
    }
    throw new RequestError(404, "This action is unavailable in the review environment.");
  } catch (error) {
    if (res.headersSent) return;
    if (error instanceof RequestError) return json(res, error.status, { error: error.message });
    if (error instanceof ReviewDefenseError) return json(res, 409, { error: error.message });
    console.error("Review request failed", error);
    json(res, 503, { error: "The review data service is unavailable." });
  }
}
