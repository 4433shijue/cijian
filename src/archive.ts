import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";
import { db } from "./db";
import type { ContextReport } from "./types";

export interface ArchiveBlock {
  id: string;
  storyId: string;
  data: Uint8Array;
}
const decode = (block: ArchiveBlock) => strFromU8(gunzipSync(block.data));
async function hash(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}

// Store the repeated text independently of per-request counters and order.
// Splitting after serialization of individual string fields preserves exact whitespace.
export async function pack(storyId: string, report: ContextReport) {
  const texts = new Map<string, number>();
  const body = JSON.stringify(report, (_, v) => {
    if (typeof v !== "string" || v.length < 96) return v;
    const parts = v.split(/(?<=\n)/);
    return {
      fragments: parts.map((t) => {
        if (t.length < 64) return t;
        if (!texts.has(t)) texts.set(t, texts.size);
        return texts.get(t);
      }),
    };
  });
  const blocks: ArchiveBlock[] = [];
  for (const t of [...texts.keys(), body]) {
    const id = storyId + ":" + (await hash(t));
    const data = gzipSync(strToU8(t), { level: 4, mtime: 0 });
    if (decode({ id, storyId, data }) !== t)
      throw Error("原始文字不能无损压缩");
    blocks.push({ id, storyId, data });
  }
  return blocks;
}
export function unpack(blocks: ArchiveBlock[]): ContextReport {
  const texts = blocks.map(decode);
  return JSON.parse(texts.pop()!, (_, v) =>
    Array.isArray(v?.fragments)
      ? v.fragments
          .map((part: string | number) =>
            typeof part === "number" ? texts[part] : part,
          )
          .join("")
      : v,
  );
}
export async function expand(report: ContextReport) {
  if (!report.archiveIds) return report;
  const rows = await db.requestBlocks.bulkGet(report.archiveIds);
  if (rows.some((r) => !r)) throw Error("参考快照不完整，正文仍然保留");
  return unpack(rows as ArchiveBlock[]);
}
export async function archiveEvent(id: string) {
  const event = await db.events.get(id);
  const report = event?.request;
  if (!event || !report || report.archiveIds || event.status !== "complete")
    return;
  const blocks = await pack(event.storyId, report);
  const original = JSON.stringify(report);
  if (JSON.stringify(unpack(blocks)) !== original)
    throw Error("请求快照核对失败");
  await db.transaction("rw", db.events, db.requestBlocks, async () => {
    const current = await db.events.get(id);
    if (
      current?.versionId !== event.versionId ||
      current.storyId !== event.storyId ||
      JSON.stringify(current.request) !== original
    )
      return;
    const ids = blocks.map((b) => b.id);
    const known = await db.requestBlocks.bulkGet(ids);
    const missing = blocks.filter((b, i) => {
      const old = known[i];
      if (old && decode(old) !== decode(b)) throw Error("参考快照内容不符");
      return !old;
    });
    await db.requestBlocks.bulkPut(missing);
    await db.events.update(id, {
      request: {
        archiveIds: ids,
        system: "",
        user: "",
        included: [],
        omitted: [],
        estimate: report.estimate,
        limit: report.limit,
        prefixReuse: report.prefixReuse,
        usage: report.usage,
        durationMs: report.durationMs,
      },
    });
  });
}
export async function migrateArchive() {
  const keys = await db.events.toCollection().primaryKeys();
  for (let i = 0; i < keys.length; i += 8) {
    const rows = await db.events.bulkGet(keys.slice(i, i + 8));
    for (const e of rows)
      if (e?.request && !e.request.archiveIds) await archiveEvent(e.id);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
