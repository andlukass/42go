import { type CheerioAPI, load } from "cheerio";
import type {
  CoalitionDetails,
  CoalitionPerson,
  CoalitionSummary,
} from "../src/home/coalition-data.ts";

const clean = (text: string) => text.replace(/\s+/g, " ").trim();
function background(style = "") {
  const value = /url\(['"]?([^)'"\s]+)['"]?\)/.exec(style)?.[1];
  return value?.startsWith("https://cdn.intra.42.fr/") ? value : null;
}
function emblem($: CheerioAPI, selector: string) {
  const svg = $(selector).first();
  return svg.length
    ? `data:image/svg+xml;base64,${Buffer.from($.html(svg)).toString("base64")}`
    : null;
}
function person(html: string): CoalitionPerson | null {
  const row = load(html);
  const link = row('a[href*="/users/"]').first();
  const login = /\/users\/([a-z0-9][a-z0-9_-]{0,31})$/.exec(link.attr("href") ?? "")?.[1];
  if (!login) return null;
  return {
    login,
    name: clean(link.text()) || login,
    photo: background(row('[style*="background-image"]').first().attr("style")),
    score: clean(row(".coalition-span").last().text()),
  };
}
export function parseCoalitionDetails(html: string): CoalitionDetails {
  const $ = load(html);
  if (!$("#coalition-page").length) throw new Error("42 did not return a coalition page.");
  const name = clean($("#coalition-flag-name h3").text());
  const color =
    /#[\da-f]{6}/i.exec($("#coalition-flag-name h3 span").attr("style") ?? "")?.[0] ?? "#007d80";
  const top = (title: string) =>
    $("#coalition-page h4")
      .filter((_, el) => clean($(el).text()).toLowerCase() === title)
      .first()
      .parent()
      .find('[id="coalition-top-user"]')
      .toArray()
      .flatMap((el) => {
        const user = person($.html(el));
        return user ? [user] : [];
      });
  const scores = scoreRows($);
  const links = $("#coalition-page a[href]")
    .toArray()
    .flatMap((el) => {
      const href = $(el).attr("href") ?? "";
      return /^\/blocs\/[1-9]\d*\/(?:coalitions(?:\/[a-z0-9_-]+)?\/scores|scores)$/.test(href)
        ? [{ label: clean($(el).text()), path: href }]
        : [];
    });
  return {
    name,
    color,
    cover: background($("#coalition-cover").attr("style")),
    emblem: emblem($, ".coalition-flag--icon"),
    score: clean($("#coalition-global-data .coalition-span").first().text()),
    master: person($.html($('[id="coalition-global-data"]').eq(1))),
    weekly: top("top contributor of the week"),
    tournament: top("top contributor of the tournament"),
    scores,
    links,
  };
}
export function parseCoalitionList(html: string) {
  const $ = load(html);
  const items: CoalitionSummary[] = $("a.opacity-hover[href]")
    .toArray()
    .flatMap((el) => {
      const link = $(el);
      const slug = /\/coalitions\/([a-z0-9_-]+)$/.exec(link.attr("href") ?? "")?.[1];
      if (!slug) return [];
      const row = link.parent().parent();
      const people = row
        .find('a[href*="/users/"]')
        .toArray()
        .flatMap((e) => {
          const user = person($.html(e));
          return user ? [user] : [];
        });
      return [
        {
          slug,
          name: clean(link.find("h4").first().text()),
          color: /#[\da-f]{6}/i.exec(link.find("h4").first().attr("style") ?? "")?.[0] ?? "#007d80",
          cover: background(link.find(".coalition-index-bg").attr("style")),
          emblem: emblem($, `[href="${link.attr("href")}"] .coalition-flag--icon`),
          score: clean(link.find("h2 b").text()),
          master: people[0] ?? null,
          topScorer: people[1] ?? null,
          bonus: clean(link.find("small").text()),
          manualPoints: clean(row.find("h2").last().text()),
        },
      ];
    });
  if (!items.length) throw new Error("42 did not return the coalitions list.");
  const end = $("h3.big-title").first();
  const endDate = end.find("[data-long-date]").attr("data-long-date")?.slice(0, 10);
  return { end: clean(end.text()) + (endDate ? ` · ${endDate}` : ""), items };
}

function scoreRows($: CheerioAPI) {
  return $("table tbody tr")
    .toArray()
    .flatMap((el, index) => {
      const row = $(el);
      const cells = row.find("td");
      const user = person($.html(el));
      return user
        ? [
            {
              id: `${user.login}-${row.find("[data-long-date]").attr("data-long-date") ?? "score"}-${index}`,
              user,
              date: clean(cells.eq(0).text()),
              reason: clean(cells.eq(2).text()),
              score: clean(cells.eq(3).text()),
              positive: !row.hasClass("substraction") && !row.hasClass("subtraction"),
            },
          ]
        : [];
    });
}

export function parseCoalitionScores(html: string) {
  const $ = load(html);
  const name = clean($('h3 a[href*="/coalitions/"]').first().text());
  if (!name || !$("table").length) throw new Error("42 did not return coalition scores.");
  const text = clean($("body").text());
  const range = /Displaying entries ([\d,]+)\s*[-–]\s*([\d,]+) of ([\d,]+) in total/i.exec(text);
  const all = /Displaying all ([\d,]+) entries/i.exec(text);
  const count = (value: string) => Number(value.replaceAll(",", ""));
  const pagination = range
    ? { from: count(range[1]), to: count(range[2]), total: count(range[3]) }
    : all
      ? { from: 1, to: count(all[1]), total: count(all[1]) }
      : /Displaying (?:1|one) entry/i.test(text)
        ? { from: 1, to: 1, total: 1 }
        : /(?:Displaying no entries|No entries found)/i.test(text)
          ? { from: 0, to: 0, total: 0 }
          : null;
  return {
    name,
    color: /#[\da-f]{6}/i.exec($("h3 span").attr("style") ?? "")?.[0] ?? "#007d80",
    period: clean($("h4").first().text()),
    scores: scoreRows($),
    hasMore: !!$('a[rel="next"]').length,
    pagination,
  };
}

export function parseCoalitionStats(body: string) {
  const value: unknown = JSON.parse(body);
  if (!Array.isArray(value) || value.length > 50)
    throw new Error("42 returned invalid score history.");
  return value.map((series) => {
    if (
      !series ||
      typeof series.name !== "string" ||
      !/^#[\da-f]{6}$/i.test(series.color) ||
      !Array.isArray(series.data) ||
      series.data.length > 25000 ||
      !series.data.every(
        (point: unknown, index: number) =>
          Array.isArray(point) &&
          point.length === 2 &&
          point.every((n: unknown) => typeof n === "number" && Number.isSafeInteger(n)) &&
          Math.abs(point[0]) <= 8.64e15 &&
          (index === 0 || point[0] >= series.data[index - 1][0]),
      )
    )
      throw new Error("42 returned invalid score history.");
    return { name: series.name, color: series.color, data: series.data as [number, number][] };
  });
}
