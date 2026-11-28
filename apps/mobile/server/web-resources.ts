import type { ServerResponse } from "node:http";
import { json } from "@42go/portal-server/http";
import { readPortalPage } from "@42go/portal-server/slots";
import { load } from "cheerio";
import {
  parseCoalitionDetails,
  parseCoalitionList,
  parseCoalitionScores,
  parseCoalitionStats,
} from "./coalitions.ts";

const intrapy = "https://intrapy.intra.42.fr/api/v1";
const profileOrigin = "https://profile.intra.42.fr";
const projectsOrigin = "https://projects.intra.42.fr";
const metaOrigin = "https://meta.intra.42.fr";
const achievementImage = /^https:\/\/cdn\.intra\.42\.fr(\/achievement\/image\/([1-9]\d*)\/[^?#]+)$/;
const loginPattern = "[a-z0-9][a-z0-9_-]{0,31}";
const loginRegex = new RegExp(`^${loginPattern}$`);
type WebIdentity = { id: number; accessToken: string };
type WebSession = WebIdentity & { cookieSession: string };

type WebProfile = {
  id: number;
  login: string;
  first_name?: string;
  last_name?: string;
  display_name?: string;
  email?: string;
  phone?: string;
  location?: string;
  wallet?: number;
  evaluation_points?: number;
  data_erasure_date?: string;
  alumnized_at?: string;
  profile_picture?: string;
  titles?: { title_id: number; name?: string; title?: string; selected?: boolean }[];
};

type WebCursus = {
  id: number;
  cursus_id?: number;
  name: string;
  slug: string;
  level: number;
  progress?: number;
  grade?: string;
};

type WebCampus = {
  id: number;
  campus_id?: number;
  name: string;
  country?: string;
  time_zone?: string;
  timezone?: string;
  is_primary?: boolean;
};

function webJson(session: WebIdentity, url: string) {
  return fetch(url, {
    headers: { Authorization: `Bearer ${session.accessToken}`, Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

export function readWebProfile(session: WebIdentity, user: string) {
  if (!loginRegex.test(user)) throw new Error("Invalid 42 profile.");
  return webJson(session, `${intrapy}/users/${user}`);
}

export function webProfileImage(profile: WebProfile) {
  const source = profile.profile_picture;
  if (typeof source !== "string" || !URL.canParse(source)) return undefined;
  const photo = new URL(source);
  if (
    photo.origin !== "https://cdn.intra.42.fr" ||
    photo.username ||
    photo.password ||
    !photo.pathname.startsWith("/users/")
  )
    return undefined;
  return { link: photo.href, versions: { small: photo.href } };
}

async function payload<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`42 returned HTTP ${response.status}.`);
  return (await response.json()) as T;
}

async function portalPage(
  session: WebSession,
  origin: string,
  path: string,
  format: "html" | "json" = "html",
) {
  const result = await readPortalPage(session.cookieSession, new URL(path, origin), format);
  if (result.status !== 200) throw new Error(`42 portal returned HTTP ${result.status}.`);
  return result.body;
}

async function readProfile(session: WebSession, res: ServerResponse, identifier: string) {
  const response = await readWebProfile(session, identifier);
  if (!response.ok) {
    json(res, response.status, { error: "42 could not load this profile." });
    return;
  }
  const user = await payload<WebProfile>(response);
  if (
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    typeof user.login !== "string" ||
    !loginRegex.test(user.login) ||
    (/^\d+$/.test(identifier)
      ? user.id !== Number(identifier)
      : identifier === "me"
        ? user.id !== session.id
        : user.login !== identifier)
  ) {
    json(res, 502, { error: "42 returned an invalid profile." });
    return;
  }
  const [courses, campuses] = await Promise.all([
    webJson(session, `${intrapy}/users/${user.id}/cursus`).then(payload<WebCursus[]>),
    webJson(session, `${intrapy}/users/${user.id}/campus`).then(payload<WebCampus[]>),
  ]);
  json(res, 200, {
    id: user.id,
    login: user.login,
    displayname:
      user.display_name ||
      [user.first_name, user.last_name].filter(Boolean).join(" ") ||
      user.login,
    email: user.email ?? "",
    phone: user.phone,
    location: user.location,
    wallet: user.wallet,
    anonymize_date: user.data_erasure_date,
    alumnized_at: user.alumnized_at,
    correction_point: user.evaluation_points,
    image: webProfileImage(user),
    titles: user.titles?.map(({ title_id, name, title }) => ({
      id: title_id,
      name: name ?? title,
    })),
    titles_users: user.titles?.map(({ title_id, selected }) => ({ title_id, selected })),
    campus: campuses.map((campus) => ({
      ...campus,
      id: campus.campus_id ?? campus.id,
      time_zone: campus.time_zone ?? campus.timezone,
    })),
    campus_users: campuses.map(({ id, campus_id, is_primary }) => ({
      campus_id: campus_id ?? id,
      is_primary,
    })),
    cursus_users: courses.map((course) => ({
      level: course.level + (course.progress ?? 0) / 100,
      grade: course.grade,
      cursus: { id: course.cursus_id ?? course.id, name: course.name, slug: course.slug },
    })),
  });
}

export function parseWebLogtime(data: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(data).flatMap(([day, time]) => {
      const match = typeof time === "string" && /^(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)$/.exec(time);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !match) return [];
      return [[day, (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000]];
    }),
  );
}

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

function webDate(value: string, utc = false) {
  const input = clean(value);
  if (!input) return null;
  const time = Date.parse(utc ? `${input} UTC` : input);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function parseWebAchievements(html: string) {
  const $ = load(html);
  if (!$(".achievements-container").length)
    throw new Error("42 did not return the achievements page.");
  return $(".achievement-item")
    .toArray()
    .flatMap((el) => {
      const row = $(el);
      const source = row.find(".achievement-item--image img").attr("src") ?? "";
      const image = achievementImage.exec(source);
      const name = clean(row.find("h1").first().text());
      if (!image || !name) return [];
      return [
        {
          id: Number(image[2]),
          name,
          description: clean(row.find(".achievement-item--content > p").first().text()),
          image: image[1],
          kind: row.attr("data-kind"),
          tier: row.attr("data-tier"),
          nbr_of_success: Number(row.attr("data-position")) || null,
          earned: row.attr("data-done") === "true",
          earned_at: webDate(row.find(".achieved p").text()),
        },
      ];
    });
}

export function parseWebEvaluations(html: string, kind: "points" | "feedback", page: number) {
  const $ = load(html);
  const step = page * 1000;
  const hasMore = $(".pagination .next a").length > 0;
  const participant = (login: string | undefined, id: number) =>
    login && loginRegex.test(login) ? { login, id } : undefined;
  if (kind === "points") {
    if (!$(".changelogs-list, .container-item").length)
      throw new Error("42 did not return evaluation logs.");
    const entries = $(".changelog-item")
      .toArray()
      .flatMap((entry, index) => {
        const row = $(entry);
        const change = row.find(".title code[data-count]");
        const sum = Number(change.text().trim());
        const total = Number(change.attr("data-count"));
        const created_at = webDate(change.attr("data-date") ?? "");
        if (!created_at || !Number.isFinite(sum) || !Number.isFinite(total)) return [];
        const context = row.find(".content").contents().toArray();
        const boundary = context.findIndex((node) => node.type === "tag" && node.name === "br");
        return [
          {
            id: step + index,
            reason: clean(row.find(".reason").text()),
            sum,
            total,
            created_at,
            context: context.slice(0, boundary === -1 ? undefined : boundary).flatMap((node) => {
              const text = clean($(node).text());
              const login = $(node).attr("data-tooltip-login");
              return text
                ? [{ text, login: login && loginRegex.test(login) ? login : undefined }]
                : [];
            }),
          },
        ];
      });
    return { entries, hasMore };
  }
  if (!$(".table-list, .container-item").length)
    throw new Error("42 did not return feedback logs.");
  const entries = $(".scaleteam-list-item")
    .toArray()
    .flatMap((entry, index) => {
      const row = $(entry);
      const header = row.find(".header");
      const links = header.find("a[data-tooltip-login]").toArray();
      const corrector = participant($(links[0]).attr("data-tooltip-login"), 1);
      const leader = participant($(links[1]).attr("data-tooltip-login"), 2);
      const scheduled_label = clean(
        header
          .children("b")
          .filter((_, node) => !$(node).find("a").length)
          .last()
          .text(),
      );
      const begin_at = webDate(scheduled_label, true) ?? "";
      if (!scheduled_label) return [];
      const project_name = clean(header.find(".pull-right > b").text());
      const target = /^\/([1-9]\d*)\/([a-z0-9][a-z0-9_-]{0,31})$/.exec(
        header.find(".pull-right a").attr("href") ?? "",
      );
      const flag = header.find("code.rating");
      const score = (selector: string) => {
        const match = /^(\d+(?:\.\d+)?)/.exec(clean(row.find(selector).text()));
        return match ? Number(match[1]) : null;
      };
      return [
        {
          id: step + index,
          begin_at,
          scheduled_label,
          corrector,
          correcteds: leader ? [leader] : [],
          project_name,
          project_slug: target?.[1],
          team: { name: clean($(links[1]).text()), users: leader ? [leader] : [] },
          flag: flag.length
            ? { name: clean(flag.text()), positive: flag.attr("data-positive") !== undefined }
            : null,
          final_mark: score(".final-mark .rating"),
          comment: clean(row.find(".final-mark .comment").text()),
          feedback_rating: score(".feedback .rating"),
          feedback: clean(row.find(".feedback .comment").text()),
        },
      ];
    });
  return { entries, hasMore };
}

async function loginFor(session: WebSession, id: string) {
  const user = await readWebProfile(session, id).then(payload<WebProfile>);
  if (String(user.id) !== id || typeof user.login !== "string" || !loginRegex.test(user.login))
    throw new Error("Invalid 42 user.");
  return user.login;
}

export async function handleWebResources(res: ServerResponse, url: URL, session: WebSession) {
  const path = url.pathname.slice("/api".length);
  const profile = new RegExp(`^/users/(?:([1-9]\\d{0,9})|by-login/(${loginPattern}))$`).exec(path);
  const pageParam = url.searchParams.get("page[number]") ?? "1";
  if (!/^[1-9]\d{0,3}$/.test(pageParam)) {
    json(res, 400, { error: "Invalid page." });
    return true;
  }
  const page = Number(pageParam);
  try {
    const stats = /^\/blocs\/([1-9]\d{0,9})\/stats$/.exec(path);
    if (stats && !url.search) {
      const body = await portalPage(session, profileOrigin, path, "json");
      json(res, 200, parseCoalitionStats(body));
      return true;
    }
    const scores = /^\/blocs\/([1-9]\d{0,9})\/coalitions\/([a-z0-9_-]{1,100})\/scores$/.exec(path);
    if (scores) {
      if ([...url.searchParams.keys()].some((key) => key !== "page[number]" && key !== "search"))
        return false;
      const search = url.searchParams.get("search") ?? "";
      if (search.length > 200) {
        json(res, 400, { error: "Search must be 200 characters or fewer." });
        return true;
      }
      const filters = new URLSearchParams({ page: String(page) });
      if (search) filters.set("search", search);
      const html = await portalPage(session, profileOrigin, `${path}?${filters}`);
      json(res, 200, parseCoalitionScores(html));
      return true;
    }
    const coalitionRoute = /^\/blocs\/([1-9]\d{0,9})\/coalitions(?:\/([a-z0-9_-]{1,100}))?$/.exec(
      path,
    );
    if (coalitionRoute && !url.search) {
      const html = await portalPage(session, profileOrigin, path);
      json(res, 200, coalitionRoute[2] ? parseCoalitionDetails(html) : parseCoalitionList(html));
      return true;
    }
    if (path === "/me" || profile) {
      if (url.search) return false;
      await readProfile(session, res, profile?.[1] ?? profile?.[2] ?? "me");
      return true;
    }

    const project = /^\/projects\/([a-z0-9_-]{1,150})$/.exec(path);
    if (project && !url.search) {
      const html = await portalPage(session, projectsOrigin, `/projects/${project[1]}`);
      const $ = load(html);
      const name = clean($("#project-show .project-header h3").text());
      if (!name) throw new Error("42 did not return the project page.");
      json(res, 200, {
        name,
        slug: project[1],
        id:
          Number($("#projects_registrations_stats").attr("project_id")) ||
          Number(project[1]) ||
          null,
      });
      return true;
    }

    const projects = /^\/users\/([1-9]\d{0,9})\/projects\/ongoing$/.exec(path);
    if (projects) {
      const id = projects[1];
      const requestedCourse = url.searchParams.get("cursus_id");
      if (requestedCourse !== null && !/^[1-9]\d{0,9}$/.test(requestedCourse)) return false;
      const courses = requestedCourse
        ? [Number(requestedCourse)]
        : (await webJson(session, `${intrapy}/users/${id}/cursus`).then(payload<WebCursus[]>)).map(
            (course) => course.cursus_id ?? course.id,
          );
      const results = await Promise.all(
        courses.map((course) =>
          webJson(session, `${intrapy}/users/${id}/projects/ongoing?cursus_id=${course}`).then(
            payload<{ project_name: string; project_slug: string }[]>,
          ),
        ),
      );
      const unique = new Map(
        results.flat().map((project) => [
          project.project_slug,
          {
            status: "in_progress",
            project: { name: project.project_name, slug: project.project_slug },
          },
        ]),
      );
      json(res, 200, [...unique.values()]);
      return true;
    }

    const userResource =
      /^\/users\/([1-9]\d{0,9})\/(locations_stats|quests_users|correction_point_historics|scale_teams\/as_corrector|coalitions)$/.exec(
        path,
      );
    if (userResource) {
      const [, id, resource] = userResource;
      if (resource === "locations_stats") {
        const stats = await webJson(
          session,
          `https://translate.intra.42.fr/users/${id}/locations_stats/`,
        ).then(payload<Record<string, unknown>>);
        json(res, 200, parseWebLogtime(stats));
        return true;
      }
      if (resource === "coalitions") {
        const cursus = url.searchParams.get("cursus") ?? "";
        if (!/^[a-z0-9_-]{1,64}$/.test(cursus)) return false;
        const coalitionPage = await readPortalPage(
          session.cookieSession,
          new URL(`/users/${id}/coalitions?cursus=${cursus}`, profileOrigin),
          "json",
        );
        if (coalitionPage.status === 404 || coalitionPage.status === 204) json(res, 200, null);
        else {
          if (coalitionPage.status !== 200) throw new Error("42 could not load this coalition.");
          const value = JSON.parse(coalitionPage.body);
          const coalition = value?.coalitions_user?.coalition;
          const bloc = value?.available_blocs?.[0]?.id;
          json(
            res,
            200,
            coalition
              ? {
                  ...coalition,
                  ...(Number.isSafeInteger(bloc) && bloc > 0 ? { bloc_id: bloc } : {}),
                }
              : null,
          );
        }
        return true;
      }
      const login = await loginFor(session, id);
      if (resource === "quests_users") {
        const $ = load(await portalPage(session, profileOrigin, `/users/${login}/quests`));
        if (!$(".quests-list").length) throw new Error("42 did not return the quests page.");
        json(
          res,
          200,
          $(".quest-item-header[data-quest]")
            .toArray()
            .flatMap((node) => {
              const item = $(node);
              const id = Number(item.attr("data-quest"));
              const name = clean(item.find("span").first().text());
              if (!id || !name) return [];
              const detail = $(`[data-quest-detail="${id}"]`).first();
              const status = item.attr("data-status");
              const date = webDate(
                detail.find("[data-long-date]").first().attr("data-long-date") ?? "",
              );
              return [
                {
                  id,
                  status,
                  quest: { name, description: clean(detail.children("p").first().text()) || null },
                  validated_at: status === "validated" ? date : null,
                  end_at: status === "expired" ? date : null,
                },
              ];
            }),
        );
        return true;
      }
      const feedback = resource === "scale_teams/as_corrector";
      const source = await portalPage(
        session,
        feedback ? projectsOrigin : profileOrigin,
        `/users/${login}/${feedback ? "feedbacks" : "correction_point_historics"}?page=${page}`,
      );
      json(res, 200, parseWebEvaluations(source, feedback ? "feedback" : "points", page));
      return true;
    }

    const awardId = path === "/achievements_users" ? url.searchParams.get("filter[user_id]") : null;
    const catalog = /^\/campus\/[1-9]\d{0,9}\/achievements$/.test(path);
    if (awardId || catalog) {
      const allowed = catalog
        ? new Set(["page[number]", "page[size]", "sort", "filter[visible]", "user_id"])
        : new Set(["page[number]", "page[size]", "sort", "filter[user_id]", "filter[rewarded]"]);
      if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return false;
      const id = awardId ?? url.searchParams.get("user_id") ?? String(session.id);
      if (!/^[1-9]\d{0,9}$/.test(id)) return false;
      const result = catalog
        ? parseWebAchievements(
            await portalPage(
              session,
              profileOrigin,
              `/users/${await loginFor(session, id)}/achievements`,
            ),
          )
        : (
            await webJson(session, `${intrapy}/users/${id}/achievements`).then(
              payload<
                {
                  name: string;
                  description: string;
                  tier?: string;
                  achieved_at: string;
                  svg: string;
                }[]
              >,
            )
          ).flatMap((item) => {
            const image = achievementImage.exec(item.svg);
            if (!image) return [];
            const achievement = {
              id: Number(image[2]),
              name: item.name,
              description: item.description,
              tier: item.tier,
              image: image[1],
            };
            return [{ achievement_id: achievement.id, created_at: item.achieved_at, achievement }];
          });
      json(res, 200, result.slice((page - 1) * 100, page * 100));
      return true;
    }

    if (path === "/campus") {
      const campuses = await webJson(session, `${intrapy}/users/${session.id}/campus`).then(
        payload<WebCampus[]>,
      );
      json(
        res,
        200,
        campuses.map((item) => ({
          id: item.campus_id ?? item.id,
          name: item.name,
          country: item.country,
          time_zone: item.time_zone ?? item.timezone,
        })),
      );
      return true;
    }

    const occupancy = /^\/campus\/([1-9]\d{0,9})\/locations$/.exec(path);
    if (occupancy) {
      const [, campus] = occupancy;
      if (url.searchParams.get("filter[active]") === "false") return false;
      const raw = JSON.parse(
        await portalPage(session, metaOrigin, `/campus/${campus}/clusters.json`, "json"),
      );
      if (!Array.isArray(raw)) throw new Error("42 did not return occupied seats.");
      const locations = raw.flatMap((seat, index) =>
        Number(seat?.campus_id) === Number(campus) &&
        !seat.end_at &&
        typeof seat.host === "string" &&
        typeof seat.login === "string" &&
        loginRegex.test(seat.login)
          ? [
              {
                id: index + 1,
                host: seat.host,
                end_at: null,
                user: {
                  login: seat.login,
                  image: { link: seat.image, versions: { small: seat.cdn_uri } },
                },
              },
            ]
          : [],
      );
      json(res, 200, locations.slice((page - 1) * 100, page * 100));
      return true;
    }
    return false;
  } catch {
    json(res, 502, { error: "42 could not load this resource. Try again." });
    return true;
  }
}
