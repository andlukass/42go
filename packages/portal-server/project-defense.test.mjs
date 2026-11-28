import assert from "node:assert/strict";
import test from "node:test";
import { defenseChoices, defenseLink, projectDefense } from "./project-defense.ts";
import { parseProjectTeams, projectGiveUpAction } from "./project-details.ts";

const own = `<div id="teams-accordion"><div class="team-item"><span class="team-name">My group</span>
<div class="team-content" id="team-123"><div class="team-subtitle">Peer evaluations (0/3)</div>
<div class="team-notice">No evaluation has been made, 3 needed!</div>
<a href="/projects/test/slots?team_id=123">Subscribe to defense</a></div></div></div>`;
const calendar = `<meta name="csrf-token" content="private-csrf"><div id="calendar" data-duration="2"
data-index-url="/projects/test/slots.json?team_id=123"
data-update-url="/projects/test/slots/:ids.json?team_id=123"></div>`;
const events = [{ ids: "101,102,103", start: "2035-01-01T10:00:00Z", end: "2035-01-01T10:45:00Z" }];
function fixture() {
  const reads = [],
    writes = [];
  let current = events;
  const response = (value) => ({
    ok: () => true,
    text: async () => value,
    json: async () => value,
  });
  return {
    reads,
    writes,
    set events(value) {
      current = value;
    },
    context: {
      get: async (url, options) => {
        reads.push({ url, options });
        if (url.endsWith("/test/mine")) return response(own);
        if (url.endsWith("/slots?team_id=123")) return response(calendar);
        assert.equal(url, "https://projects.intra.42.fr/projects/test/slots.json?team_id=123");
        return response(current);
      },
      post: async (url, options) => {
        writes.push({ url, options });
        return response({ status: 200 });
      },
    },
  };
}
const start = "2035-01-01T00:00:00Z",
  end = "2035-01-08T00:00:00Z";
test("official team controls expose permission and evaluation counts", () => {
  assert.equal(defenseLink(own, "team-123"), "/projects/test/slots?team_id=123");
  assert.equal(defenseLink(own, "team-999"), null);
  assert.equal(
    defenseLink(own.replace('href="/projects', 'href="https://evil.example/projects'), "team-123"),
    null,
  );
  const team = parseProjectTeams(own)[0];
  assert.equal(team.canScheduleDefense, true);
  assert.equal(team.evaluationSummary, "Peer evaluations (0/3)");
});
test("official duration produces all overlapping quarter-hour start choices", () => {
  assert.deepEqual(
    defenseChoices(events, 2).map(({ ids, begin_at, end_at }) => ({ ids, begin_at, end_at })),
    [
      {
        ids: ["101", "102"],
        begin_at: "2035-01-01T10:00:00.000Z",
        end_at: "2035-01-01T10:30:00.000Z",
      },
      {
        ids: ["102", "103"],
        begin_at: "2035-01-01T10:15:00.000Z",
        end_at: "2035-01-01T10:45:00.000Z",
      },
    ],
  );
});
test("availability uses only GET; booking mirrors official method override and CSRF", async () => {
  const f = fixture();
  const available = await projectDefense(f.context, "test", "team-123", start, end);
  assert.equal(available.duration, 30);
  assert.equal(f.writes.length, 0);
  await projectDefense(f.context, "test", "team-123", start, end, ["102", "103"]);
  assert.equal(f.writes.length, 1);
  assert.equal(
    f.writes[0].url,
    "https://projects.intra.42.fr/projects/test/slots/102,103.json?team_id=123",
  );
  assert.deepEqual(f.writes[0].options.form, { start, end, _method: "put" });
  assert.equal(f.writes[0].options.headers["X-CSRF-Token"], "private-csrf");
  assert.ok(f.reads.every(({ url }) => !url.endsWith("/close")));
});
test("stale, invalid, and past choices never submit a booking", async () => {
  const f = fixture();
  await assert.rejects(projectDefense(f.context, "test", "team-123", start, end, ["999", "1000"]));
  f.events = [];
  await assert.rejects(projectDefense(f.context, "test", "team-123", start, end, ["101", "102"]));
  f.events = [{ ...events[0], start: "2020-01-01T10:00:00Z" }];
  await assert.rejects(projectDefense(f.context, "test", "team-123", start, end, ["101", "102"]));
  assert.equal(f.writes.length, 0);
});

test("give up eligibility resolves the official modal and ignores its dismiss control", () => {
  const html = `<div id="teams-accordion"><div class="team-item">
    <div class="team-content" id="team-123">
      <div id="giveupModal"><button data-dismiss="modal"><span>Give up</span></button>
        <form method="post" action="/projects/test/teams/123/give_up">
          <input name="_method" value="put"><button type="submit">Give up test</button>
        </form></div>
      <button data-toggle="modal" data-target="#giveupModal">Give up</button>
    </div></div></div>`;
  assert.equal(projectGiveUpAction(html, "team-123").path, "/projects/test/teams/123/give_up");
  assert.equal(parseProjectTeams(html)[0].canGiveUp, true);
  assert.equal(projectGiveUpAction(html.replace("/teams/123/", "/teams/456/"), "team-123"), null);
});
