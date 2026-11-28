import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCoalitionDetails,
  parseCoalitionList,
  parseCoalitionScores,
  parseCoalitionStats,
} from "./coalitions.ts";

const flag = `<svg class="coalition-flag--icon" viewBox="0 0 10 10"><path fill="white" d="M0 0h10v10H0z"/></svg>`;
const photo = `<div style="background-image:url(https://cdn.intra.42.fr/users/example/student.jpg)"></div>`;
const person = `${photo}<a href="/users/alice">Alice Example</a><span>alice</span><span class="coalition-span">42</span>`;
const html = `<div id="coalition-page">
<div id="coalition-cover" style="background-image:url(https://cdn.intra.42.fr/coalition/cover/1/green.png)"></div>
<div id="coalition-flag-name">${flag}<h3><span style="color:#148c70">Example Guild</span></h3></div>
<div id="coalition-global-data"><span class="coalition-span">72583</span></div>
<div id="coalition-global-data">${person}</div>
<div><h4>Top contributor of the week</h4><div id="coalition-top-user">${person}</div></div>
<div><h4>Top contributor of the tournament</h4><div id="coalition-top-user">${person}</div></div>
<table><tbody><tr class="addition"><td><span data-long-date="2026-11-28 12:00:00 +0000">3 hours ago</span></td><td><a href="/users/alice">alice</a></td><td>Evaluation</td><td>42</td></tr></tbody></table>
<a href="/blocs/84/coalitions/example/scores">All scores</a><a href="/blocs/84/scores">Compare</a>
<a href="https://untrusted.example/scores">Bad link</a></div>`;

test("score history validates numeric ordered series and preserves official order and colors", () => {
  const series = [
    {
      name: "Example",
      color: "#148c70",
      data: [
        [100, 0],
        [100, 42],
        [200, -10],
      ],
    },
  ];
  assert.deepEqual(parseCoalitionStats(JSON.stringify(series)), series);
  for (const data of [
    [
      [200, 42],
      [100, 84],
    ],
    [[100, "42"]],
    [[1e20, 0]],
    [[100, 1e300]],
  ]) {
    assert.throws(() => parseCoalitionStats(JSON.stringify([{ ...series[0], data }])));
  }
  assert.throws(() => parseCoalitionStats("<h1>Sign in</h1>"));
  assert.deepEqual(parseCoalitionStats("[]"), []);
});

test("individual score history parses dates, deductions, period and pagination", () => {
  const markup = `<h3><span style="color:#148c70"><a href="/blocs/84/coalitions/example">Example</a></span></h3><h4>From 01/11/2026 To 01/04/2027</h4>${html.match(/<table>[\s\S]*?<\/table>/)[0]}<a rel="next" href="?page=2">Next</a>`;
  const result = parseCoalitionScores(markup.replace('class="addition"', 'class="substraction"'));
  assert.equal(result.name, "Example");
  assert.equal(result.color, "#148c70");
  assert.equal(result.hasMore, true);
  assert.equal(result.scores[0].positive, false);
  assert.match(result.period, /01\/04\/2027/);
  assert.equal(parseCoalitionScores(markup.replace('rel="next"', "")).hasMore, false);
  for (const [summary, expected] of [
    ["Displaying entries 1 - 25 of 250 in total", { from: 1, to: 25, total: 250 }],
    ["Displaying entries 26–50 of 1,250 in total", { from: 26, to: 50, total: 1250 }],
    ["Displaying all 10 entries", { from: 1, to: 10, total: 10 }],
    ["Displaying 1 entry", { from: 1, to: 1, total: 1 }],
    ["No entries found", { from: 0, to: 0, total: 0 }],
  ]) {
    assert.deepEqual(parseCoalitionScores(`${markup}<div>${summary}</div>`).pagination, expected);
  }
  assert.equal(parseCoalitionScores(markup).pagination, null);
  assert.throws(() => parseCoalitionScores("<h1>Sign in</h1>"));
});

test("coalition detail preserves official sections, assets, scores and profile links", () => {
  const data = parseCoalitionDetails(html);
  assert.equal(data.name, "Example Guild");
  assert.equal(data.color, "#148c70");
  assert.equal(data.score, "72583");
  assert.equal(data.master.login, "alice");
  assert.equal(data.weekly[0].name, "Alice Example");
  assert.equal(data.tournament[0].score, "42");
  assert.equal(data.scores[0].reason, "Evaluation");
  assert.equal(data.scores[0].score, "42");
  assert.equal(data.links.length, 2);
  assert.match(data.cover, /^https:\/\/cdn\.intra\.42\.fr\//);
  assert.match(data.emblem, /^data:image\/svg\+xml;base64,/);
  assert.throws(() => parseCoalitionDetails("<h1>Sign in</h1>"));
  assert.equal(
    parseCoalitionDetails(
      html.replace(
        "https://cdn.intra.42.fr/coalition/cover/1/green.png",
        "https://untrusted.example/cover.png",
      ),
    ).cover,
    null,
  );
});

test("coalition ranking preserves order, bonus and master information", () => {
  const data =
    parseCoalitionList(`<h3 class="big-title">End<span data-long-date="2027-04-16 15:00:00 +0100"></span></h3><div><div>
    <a class="opacity-hover" href="/blocs/84/coalitions/example"><div class="coalition-index-bg" style="background-image:url(https://cdn.intra.42.fr/coalition/cover/1/green.png)">${flag}</div><h4 style="color:#148c70">Example Guild</h4><small>4.2% bonus experience</small><h2><b>72583</b></h2></a>
    <div>${person}</div><div>${person}</div><h2>420</h2>
    </div></div>`);
  assert.equal(data.items[0].slug, "example");
  assert.equal(data.items[0].score, "72583");
  assert.equal(data.items[0].master.login, "alice");
  assert.equal(data.items[0].manualPoints, "420");
  assert.equal(data.items[0].bonus, "4.2% bonus experience");
  assert.equal(data.end, "End · 2027-04-16");
  assert.throws(() => parseCoalitionList("<h1>Sign in</h1>"));
});
