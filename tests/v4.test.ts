import "fake-indexeddb/auto";
import { beforeEach, it, expect } from "vitest";
import { db, initialize } from "../src/db";
import {
  archiveEvent,
  expand,
  migrateArchive,
  pack,
  unpack,
} from "../src/archive";
import { exportBackup, importBackup } from "../src/backup";
import { buildContext } from "../src/context";
import { suggestions, relationshipText } from "../src/relations";
import { uid, type Story, type SceneEvent, type Profile } from "../src/types";

let story: Story;
beforeEach(async () => {
  await db.delete();
  await db.open();
  await initialize();
  story = (await db.stories.toArray())[0];
});
function scene(seq = 1, text = "我明天会带伞。"): SceneEvent {
  const versionId = uid(),
    input = "他说。";
  return {
    id: uid(),
    storyId: story.id,
    seq,
    round: seq,
    kind: "novel",
    origin: "ai",
    speaker: "",
    participants: story.roles.map((r) => r.id),
    input,
    text,
    facts: [],
    versions: [{ id: versionId, text, input, facts: [], created: seq }],
    versionId,
    status: "complete",
    raw: "",
    error: "",
    review: false,
    deleted: false,
    created: seq,
  };
}
function suggestion(e: SceneEvent) {
  const [from, to] = story.roles.map((r) => r.id);
  const raw = {
    from,
    to,
    topic: "约定",
    text: "明天送伞",
    quote: "明天会带伞",
  };
  const entries = suggestions(
    story,
    [
      raw,
      { ...raw, quote: "并没说过" },
      { ...raw, to: from },
      { ...raw, to: "missing" },
    ],
    [e],
  );
  expect(entries).toHaveLength(1);
  return entries[0];
}
it("requires author confirmation, perspective and current evidence for relationship changes", () => {
  const e = scene(),
    r = suggestion(e);
  story.relations = [r];
  expect(relationshipText(story, [e])).toBe("");
  r.stage = "已确认";
  expect(relationshipText(story, [e], r.from)).toContain(r.text);
  expect(relationshipText(story, [e], r.to)).toBe("");
  expect(relationshipText(story, [{ ...e, versionId: uid() }])).toBe("");
  expect(relationshipText(story, [{ ...e, retracted: true }])).toBe("");
  const edit = { ...r, id: uid(), text: "带伞去车站", parent: r.id };
  story.relations.push(edit);
  expect(relationshipText(story, [e])).not.toContain(r.text);
  edit.stage = "已撤销";
  expect(relationshipText(story, [e])).toContain(r.text);
  r.stage = "已拒绝";
  expect(relationshipText(story, [e])).toBe("");
});
it("remaps both endpoints, evidence and revision when copying a v14 backup", async () => {
  const e = scene(),
    r = suggestion(e);
  r.stage = "已确认";
  await db.stories.update(story.id, {
    relations: [r, { ...r, id: uid(), parent: r.id, status: "已履行" }],
    preferencesV4: { 阅读主题: "夜间" },
  });
  await db.events.add(e);
  const b = await exportBackup();
  expect(b.version).toBe(14);
  await importBackup(b);
  const copy = (await db.stories.toArray()).find(
    (s) => s.id !== story.id && s.relations,
  )!;
  const [a, c] = copy.relations!;
  expect(a.id).not.toBe(r.id);
  expect(c.parent).toBe(a.id);
  expect(copy.preferencesV4?.["阅读主题"]).toBe("夜间");
  const events = await db.events.where("storyId").equals(copy.id).toArray();
  expect(relationshipText(copy, events)).toContain("已履行");
  expect(relationshipText(copy, [e])).toBe("");
});
it("migrates once, deduplicates, restores exact prompts and omits all traces from backups", async () => {
  const a = scene(),
    b = scene(2);
  const report = {
    system: "独立测试私密内容\r\n".repeat(35),
    user: "  \n\t首尾空白  ",
    included: [],
    omitted: [],
    estimate: 123,
    limit: 400,
  };
  await db.events.bulkAdd([
    { ...a, request: report, previousRequests: { old: report } },
    { ...b, request: report },
  ]);
  await migrateArchive();
  const count = await db.requestBlocks.count();
  expect(count).toBeGreaterThan(0);
  await archiveEvent(a.id);
  await migrateArchive();
  expect(await db.requestBlocks.count()).toBe(count);
  const archived = (await db.events.get(a.id))!.request!;
  expect(archived.user).toBe("");
  expect((await db.events.get(b.id))!.request?.archiveIds).toEqual(
    archived.archiveIds,
  );
  expect(await expand(archived)).toEqual(report);
  const json = JSON.stringify(await exportBackup());
  expect(json).not.toMatch(/独立测试私密内容|archiveIds|previousRequests/);
  await db.requestBlocks.clear();
  await expect(expand(archived)).rejects.toThrow("不完整");
  expect((await db.events.get(a.id))!.text).toBe(a.text);
});
it("reduces serialized request payload by at least 60% over 200 turns without text loss", async () => {
  const events: SceneEvent[] = [];
  const profile: Profile = {
    id: "p",
    name: "local",
    protocol: "chat",
    model: "test",
    url: "https://example.test",
    stream: false,
    context: 64000,
    maxOutput: 3000,
    timeout: 10,
    remember: false,
  };
  const prefs = (await db.preferences.get("preferences"))!;
  const blocks = new Map<string, number>();
  let raw = 0,
    refs = 0;
  const size = (x: unknown) =>
    new TextEncoder().encode(JSON.stringify(x)).byteLength;
  for (let i = 1; i <= 200; i++) {
    const r = buildContext(
      "novel",
      story,
      events,
      [],
      [],
      prefs,
      profile,
      "他把伞递过去。第" + i + "回。",
    );
    const rows = await pack(story.id, r);
    expect(unpack(rows)).toEqual(JSON.parse(JSON.stringify(r)));
    raw += size(r);
    refs += size({
      archiveIds: rows.map((row) => row.id),
      system: "",
      user: "",
      included: [],
      omitted: [],
      estimate: r.estimate,
      limit: r.limit,
    });
    for (const { id, data, storyId } of rows)
      blocks.set(id, data.byteLength + size({ id, storyId }));
    const text = Array.from({ length: 600 }, (_, j) =>
      String.fromCharCode(
        19968 + ((i * 439 + j * 371 + Math.floor(j / 13) * i) % 10000),
      ),
    ).join("");
    events.push(scene(i, text));
  }
  const packed = refs + [...blocks.values()].reduce((x, y) => x + y, 0);
  console.info("archive bytes", raw, packed);
  expect(packed / raw).toBeLessThan(0.4);
}, 60000);
