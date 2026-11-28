import { load } from "cheerio";
import type { APIRequestContext } from "playwright";

const origin = "https://projects.intra.42.fr";
export function defenseLink(html: string, teamId: string) {
  const $ = load(html);
  const link = $("#teams-accordion .team-content")
    .filter((_, e) => $(e).attr("id") === teamId)
    .find("a[href]")
    .filter((_, e) => $(e).text().trim() === "Subscribe to defense")
    .first();
  const href = link.attr("href");
  if (!href) return null;
  const url = new URL(href, origin);
  const match = /^\/projects\/([a-z0-9_-]+)\/slots$/i.exec(url.pathname);
  return url.origin === origin &&
    match &&
    url.searchParams.get("team_id") === teamId.replace("team-", "") &&
    [...url.searchParams.keys()].every((key) => key === "team_id")
    ? url.pathname + url.search
    : null;
}

export function defenseCalendar(html: string, slug: string, teamId: string) {
  const $ = load(html);
  const calendar = $("#calendar");
  const duration = Number(calendar.attr("data-duration"));
  const base = `/projects/${slug}/slots`;
  const query = `?team_id=${teamId.replace("team-", "")}`;
  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 32 ||
    calendar.attr("data-index-url") !== `${base}.json${query}` ||
    calendar.attr("data-update-url") !== `${base}/:ids.json${query}`
  )
    throw new Error("42 did not provide an available evaluation calendar.");
  const csrf = $("meta[name='csrf-token']").attr("content");
  return { duration, index: `${base}.json${query}`, update: `${base}/:ids.json${query}`, csrf };
}

export function defenseChoices(value: unknown, duration: number) {
  if (!Array.isArray(value)) throw new Error("42 returned invalid evaluation slots.");
  return value.flatMap((event) => {
    const ids = typeof event.ids === "string" ? event.ids.split(",") : event.ids;
    const start = Date.parse(event.start);
    if (
      !Array.isArray(ids) ||
      !ids.every((id) => /^[1-9]\d*$/.test(String(id))) ||
      !Number.isFinite(start)
    )
      throw new Error("42 returned invalid evaluation slots.");
    return Array.from({ length: Math.max(0, ids.length - duration + 1) }, (_, index) => ({
      ids: ids.slice(index, index + duration).map(String),
      begin_at: new Date(start + index * 900000).toISOString(),
      end_at: new Date(start + (index + duration) * 900000).toISOString(),
    }));
  });
}

export async function projectDefense(
  context: APIRequestContext,
  slug: string,
  teamId: string,
  start: string,
  end: string,
  ids?: string[],
) {
  if (
    !/^[a-z0-9_-]+$/i.test(slug) ||
    !/^team-[1-9]\d*$/.test(teamId) ||
    !Number.isFinite(Date.parse(start)) ||
    !Number.isFinite(Date.parse(end)) ||
    Date.parse(end) <= Date.parse(start) ||
    Date.parse(end) - Date.parse(start) > 8 * 86400000
  )
    throw new Error("Choose a valid evaluation week.");
  const page = `${origin}/${slug}/mine`;
  const headers = { Accept: "text/html", "X-Requested-With": "" };
  const own = await context.get(page, { headers, maxRedirects: 0 });
  if (!own.ok()) throw new Error("42 could not load your project.");
  const link = defenseLink(await own.text(), teamId);
  if (!link?.startsWith(`/projects/${slug}/slots?`))
    throw new Error("42 does not allow scheduling an evaluation for this team.");
  const response = await context.get(origin + link, { headers, maxRedirects: 0 });
  if (!response.ok()) throw new Error("42 could not load the evaluation calendar.");
  const calendar = defenseCalendar(await response.text(), slug, teamId);
  const available = await context.get(origin + calendar.index, {
    params: { start, end },
    headers: { Accept: "application/json" },
    maxRedirects: 0,
  });
  if (!available.ok()) throw new Error("42 could not load evaluation availability.");
  const choices = defenseChoices(await available.json(), calendar.duration);
  if (!ids) return { choices, duration: calendar.duration * 15 };
  const choice = choices.find((choice) => choice.ids.join(",") === ids.join(","));
  if (!choice || Date.parse(choice.begin_at) <= Date.now())
    throw new Error("This evaluation time is no longer available. Refresh the calendar.");
  if (!calendar.csrf) throw new Error("Your project session expired. Sign in again.");
  const booked = await context.post(
    origin + calendar.update.replace(":ids", choice.ids.join(",")),
    {
      headers: {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "X-CSRF-Token": calendar.csrf,
        Origin: origin,
        Referer: origin + link,
      },
      form: { start, end, _method: "put" },
      maxRedirects: 0,
    },
  );
  const result = await booked.json();
  if (!booked.ok() || result.status !== 200)
    throw new Error(
      typeof result.message === "string" ? result.message : "42 could not book this evaluation.",
    );
  return { saved: true };
}
