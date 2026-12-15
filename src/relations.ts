import type { PhoneRecord } from "./phone-types";
import { z } from "zod";
import { uid, type Story } from "./types";

export const topics = [
  "称呼",
  "外在态度",
  "真实感受",
  "边界",
  "共同经历",
  "误解",
  "约定",
  "长期事实",
  "当前状态",
] as const;
export const states = ["待完成", "已履行", "已取消"] as const;
export const changeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  topic: z.enum(topics),
  text: z.string().trim().min(1).max(2000),
  status: z.enum(states).default("待完成"),
  quote: z.string().max(500).default(""),
});
export const relationSchema = changeSchema.extend({
  id: z.string(),
  created: z.number(),
  stage: z.enum(["待确认", "已确认", "已拒绝", "已撤销"]),
  sources: z.array(z.object({ id: z.string(), versionId: z.string() })),
  parent: z.string().optional(),
});
export type Relation = z.infer<typeof relationSchema>;
export type Evidence = {
  id: string;
  versionId: string;
  text: string;
  deleted?: boolean;
  retracted?: boolean;
};
export const proposalWire = {
  type: "array",
  items: {
    type: "object",
    properties: {
      from: { type: "string" },
      to: { type: "string" },
      text: { type: "string" },
      quote: { type: "string" },
      topic: { type: "string", enum: topics },
      status: { type: "string", enum: states },
    },
    required: ["from", "to", "text", "quote", "topic", "status"],
    additionalProperties: false,
  },
};
export function suggestions(s: Story, raw: unknown, events: Evidence[]) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).flatMap((x): Relation[] => {
    const c = changeSchema.safeParse(x);
    if (!c.success) return [];
    const v = c.data;
    const e = events.find(
      (e) =>
        v.quote.trim() &&
        e.text.includes(v.quote) &&
        !e.deleted &&
        !e.retracted,
    );
    if (
      !e ||
      v.from === v.to ||
      ![v.from, v.to].every((id) => s.roles.some((r) => r.id === id))
    )
      return [];
    return [
      {
        ...v,
        id: uid(),
        created: Date.now(),
        stage: "待确认",
        sources: [{ id: e.id, versionId: e.versionId }],
      },
    ];
  });
}
export function suggestionPrompt(s: Story) {
  return (
    "可提议有原文依据的单向人物关系变化，changes 无变化填 []。from 为认知主体，to 为对象，只用下列角色编号；quote 为一条连续逐字原文。误解只写当事人的判断。非约定的 status 填待完成。" +
    JSON.stringify(s.roles.map((r) => [r.id, r.name])) +
    "\n" +
    JSON.stringify(proposalWire)
  );
}
export function validEvidence(r: Relation, events: Evidence[]) {
  return r.sources.every((ref) =>
    events.some(
      (e) =>
        e.id === ref.id &&
        e.versionId === ref.versionId &&
        !e.deleted &&
        !e.retracted,
    ),
  );
}
export function relationshipText(
  s: Story,
  events: Evidence[],
  speaker?: string,
) {
  const names = new Map(s.roles.map((r) => [r.id, r.name]));
  const rows = (s.relations || []).filter(
    (r) =>
      r.stage === "已确认" &&
      (!speaker || r.from === speaker) &&
      names.has(r.from) &&
      names.has(r.to),
  );
  const replaced = new Set(rows.map((r) => r.parent));
  const lines = rows
    .filter((r) => !replaced.has(r.id) && validEvidence(r, events))
    .map((r) =>
      [
        names.get(r.from) + " 对 " + names.get(r.to),
        r.topic,
        r.text,
        r.topic === "约定" ? r.status : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  return lines.length
    ? "【作者确认的单向关系，仅代表前者的认知，误解不是事实；不得转述私密心理】\n" +
        lines.join("\n")
    : "";
}
export function remapRelations(
  rows: Relation[] | undefined,
  id: (k: string) => string,
) {
  return rows?.map((r) => ({
    ...r,
    id: id(r.id),
    from: id(r.from),
    to: id(r.to),
    parent: r.parent ? id(r.parent) : undefined,
    sources: r.sources.map((e) => ({
      id: id(e.id),
      versionId: id(e.versionId),
    })),
  }));
}

export function visibleSources(
  rows: PhoneRecord[],
  owner: string,
  before = Infinity,
) {
  const allowed = rows.filter(
    (r) =>
      r.seq < before &&
      r.audience.includes(owner) &&
      !r.deleted &&
      !r.retracted &&
      !r.legacyDraft,
  );
  const roots = new Set(allowed.filter((r) => !r.parentId).map((r) => r.id));
  return allowed.filter((r) => !r.parentId || roots.has(r.parentId));
}
