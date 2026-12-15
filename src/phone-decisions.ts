import { z } from "zod";
import { uid, type PromptKind } from "./types";
import { canSee, recordText } from "./phone-store";
import { phoneRecordSchema } from "./phone-types";
import {
  documentSchema,
  type PhoneAutomationStep,
  type PhoneAutoAction,
} from "./work-types";
import type { PhoneHabit, PhoneAutomationPayload } from "./work-types";
import { phoneBodySchema } from "./phone-types";
export const payload = (): PhoneAutomationPayload => ({
  records: [],
  documents: [],
  events: [],
  conversations: [],
  likes: [],
});
export const defaultHabit = (): PhoneHabit => ({
  initiative: "balanced",
  expression: "balanced",
  replyDelay: 0,
  browseEvery: 1,
  preference: "",
});
export const contentSchema = z
  .object({
    messages: z.array(phoneBodySchema).max(5),
    title: z.string(),
    text: z.string(),
    assets: z.array(z.string()),
  })
  .strict();

export const emptyAction = (): PhoneAutoAction => ({
  kind: "wait",
  conversationId: "",
  recipientId: "",
  parentId: "",
  replyTo: "",
  documentId: "",
  audience: [],
  reason: "",
  instruction: "",
  awaitUser: false,
});
export function describe(
  step: PhoneAutomationStep,
  waiting: Record<string, number>,
) {
  return `${step.context}\n【当前行动习惯】${JSON.stringify(step.options.habits[step.actorId] || defaultHabit())}\n【剧情自由度】${step.options.freedom === "limited" ? "有限创造，仅日常小事" : "主动发展，遵守作者方向与已有角色边界"}\n【作者方向】${step.options.direction}\n【剧情时间】${step.time}\n【角色编号】${JSON.stringify(step.roles)}\n【本人编号】${step.actorId}\n【用户控制角色】${step.options.takeover ? "无" : step.options.controlledRole}\n【等待用户的会话，不能继续催促】${JSON.stringify(Object.keys(waiting).filter((id) => step.snapshot.conversations.some((c) => c.id === id)))}\n【当前可用会话】${JSON.stringify(step.snapshot.conversations.map((c) => ({ id: c.id, title: c.title, members: c.members })))}\n【已读手机经历】${JSON.stringify(step.snapshot.records.map((r) => ({ id: r.id, conversationId: r.conversationId, kind: r.kind, parentId: r.parentId, speakerId: r.speakerId, audience: r.audience, text: recordText(r), assets: r.retracted ? [] : r.body.assets, time: r.time, pending: r.pending })))}\n【可知文档】${JSON.stringify(step.snapshot.documents.map((d) => ({ id: d.id, ownerId: d.ownerId, kind: d.kind, title: d.title, text: d.text, assets: d.assets, audience: d.audience })))}\n【已知事件】${JSON.stringify(step.snapshot.events.map((e) => ({ title: e.title, text: e.text, time: e.time })))}\n【可复用素材】${JSON.stringify(step.assets)}`;
}
export function actionPrompt() {
  return "选择且只选择一个行动，返回指定 JSON。kind 为 chat/moment/comment/like/note/draft/event/wait。字段无关时用空字符串、空数组或 false。chat 使用已有 conversationId；开启私聊则填写 recipientId。评论与点赞填写原动态 parentId，回复评论另填 replyTo。修改私密文档填写 documentId，且只能修改自己的文档。audience 用角色 ID，必须包含本人；评论继承动态受众。不要选择等待用户的会话。awaitUser 仅用于需要用户答复的聊天。instruction 写内容生成要求，不把计划描述成已发生。";
}
export function validateAction(
  step: PhoneAutomationStep,
  action: PhoneAutoAction,
  waiting: Record<string, number>,
) {
  const roleIds = new Set(step.roles.map((r) => r.id)),
    own = step.actorId;
  if (!step.options.takeover && own === step.options.controlledRole)
    throw Error("没有授权接管用户角色");
  if (action.audience.some((id) => !roleIds.has(id)))
    throw Error("行动包含未知受众");
  const fields: Record<PhoneAutoAction["kind"], string[]> = {
    chat: ["conversationId", "recipientId"],
    moment: [],
    comment: ["parentId", "replyTo"],
    like: ["parentId"],
    note: ["documentId"],
    draft: ["documentId", "recipientId"],
    event: [],
    wait: [],
  };
  for (const key of [
    "conversationId",
    "recipientId",
    "parentId",
    "replyTo",
    "documentId",
  ] as const)
    if (action[key] && !fields[action.kind].includes(key))
      throw Error("行动包含无关目标，请重新判断");
  if (["note", "draft"].includes(action.kind) && !action.documentId)
    action.audience = [own];
  if (action.kind === "chat") {
    const c = step.snapshot.conversations.find(
      (c) => c.id === action.conversationId,
    );
    if (action.conversationId && (!c || !c.members.includes(own)))
      throw Error("行动会话不可见");
    if (!c && (!roleIds.has(action.recipientId) || action.recipientId === own))
      throw Error("私聊对象无效");
    const existing =
      c ||
      step.snapshot.conversations.find(
        (c) =>
          c.kind === "direct" &&
          c.members.includes(own) &&
          c.members.includes(action.recipientId),
      );
    if (existing && waiting[existing.id])
      throw Error("此对话正在等待用户，请选择其他行动");
    if (existing) action.conversationId = existing.id;
  }
  if (["comment", "like"].includes(action.kind)) {
    const parent = step.snapshot.records.find(
      (r) => r.id === action.parentId && r.kind === "moment",
    );
    if (!parent || !canSee(parent, own))
      throw Error("只能回应角色实际看过的动态");
    action.audience = parent.audience;
    if (
      action.replyTo &&
      !step.snapshot.records.some(
        (r) =>
          r.id === action.replyTo && r.parentId === parent.id && canSee(r, own),
      )
    )
      throw Error("评论回复目标不可见");
  }
  if (["moment", "event", "note", "draft"].includes(action.kind)) {
    if (!action.audience.length) action.audience = [own];
    if (!action.audience.includes(own)) throw Error("行动受众必须包含本人");
  }
  if (action.recipientId && !roleIds.has(action.recipientId))
    throw Error("拟发送对象无效");
  if (action.documentId) {
    const d = step.snapshot.documents.find((d) => d.id === action.documentId);
    if (
      !["note", "draft"].includes(action.kind) ||
      !d ||
      d.ownerId !== own ||
      d.kind !== action.kind
    )
      throw Error("只能编辑自己的同类文档");
    if (action.audience.some((id) => !d.audience.includes(id)))
      throw Error("自动修改不能扩大文档知情范围");
  }
  return action;
}
export function contentKind(kind: PhoneAutoAction["kind"]): PromptKind {
  return kind === "moment"
    ? "phoneMoment"
    : kind === "comment"
      ? "phoneInteraction"
      : kind === "event"
        ? "phoneEvent"
        : ["note", "draft"].includes(kind)
          ? "phoneDocument"
          : "chat";
}
export function buildResult(
  step: PhoneAutomationStep,
  generated?: z.infer<typeof contentSchema>,
) {
  const action = step.action!,
    out = payload(),
    now = Date.now(),
    actorId = step.actorId;
  if (action.kind === "wait") return out;
  if (action.kind === "like") {
    const r = step.snapshot.records.find((r) => r.id === action.parentId)!;
    out.likes.push({
      recordId: r.id,
      actorId,
      before: r.likes.includes(actorId),
      beforeVersion: r.likeVersions?.[actorId] || "",
      versionId: uid(),
    });
    return out;
  }
  if (!generated) throw Error("缺少生成内容");
  const allowed = new Set(step.assets.map((a) => a.id));
  for (const asset of [
    ...generated.assets,
    ...generated.messages.flatMap((m) => m.assets),
  ])
    if (!allowed.has(asset)) throw Error("模型引用了未经授权的素材");
  if (["chat", "moment", "comment"].includes(action.kind)) {
    if (
      !generated.messages.length ||
      (action.kind !== "chat" && generated.messages.length !== 1)
    )
      throw Error("消息数量无效");
    let c = step.snapshot.conversations.find(
      (c) => c.id === action.conversationId,
    );
    if (action.kind === "chat" && !c) {
      c = {
        id: uid(),
        storyId: step.storyId,
        kind: "direct",
        title: "",
        avatar: "",
        members: [actorId, action.recipientId],
        created: now,
        updated: now,
      };
      out.conversations.push(c);
    }
    const audience = action.kind === "chat" ? c!.members : action.audience;
    for (const body of generated.messages) {
      if (
        !["text", "image", "sticker", "audio", "transfer", "call"].includes(
          body.type,
        )
      )
        throw Error("不允许自动生成系统消息");
      for (const assetId of body.assets) {
        const a = step.assets.find((a) => a.id === assetId)!;
        if (!a.mime.startsWith(body.type === "audio" ? "audio/" : "image/"))
          throw Error("附件类型与消息形式不匹配");
      }
      if (
        !body.text.trim() &&
        !body.assets.length &&
        !["call", "transfer"].includes(body.type)
      )
        throw Error("消息内容为空");
      if (body.assets.length > (action.kind === "moment" ? 9 : 1))
        throw Error("消息素材过多");
      if (
        action.kind !== "chat" &&
        !["text", "image", "sticker"].includes(body.type)
      )
        throw Error("朋友圈只支持文字和图片");
      if (
        body.quoteId &&
        !step.snapshot.records.some(
          (r) =>
            r.id === body.quoteId &&
            r.conversationId === c?.id &&
            canSee(r, actorId) &&
            audience.every((id) => r.audience.includes(id)),
        )
      )
        throw Error("引用消息不可见");
      const versionId = uid(),
        id = uid();
      out.records.push(
        phoneRecordSchema.parse({
          id,
          storyId: step.storyId,
          conversationId: c?.id || "",
          kind: action.kind === "chat" ? "message" : action.kind,
          parentId: action.kind === "comment" ? action.parentId : "",
          replyTo: action.kind === "comment" ? action.replyTo : "",
          speakerId: actorId,
          audience,
          body,
          time: step.time,
          seq: 0,
          round: `${step.runId}:${step.round}`,
          runId: "",
          versionId,
          versions: [
            {
              id: versionId,
              body,
              time: step.time,
              deleted: false,
              retracted: false,
              created: now,
            },
          ],
          pending: false,
          deleted: false,
          retracted: false,
          likes: [],
          origin: "ai",
          legacyId: "",
          created: now,
          updated: now,
        }),
      );
    }
  } else if (action.kind === "event") {
    if (!generated.title.trim() || !generated.text.trim())
      throw Error("剧情事件标题和正文不能为空");
    out.events.push({
      id: uid(),
      storyId: step.storyId,
      actorId,
      title: generated.title,
      text: generated.text,
      audience: action.audience,
      time: step.time,
      versionId: uid(),
      runId: step.runId,
      stepId: step.id,
      deleted: false,
      created: now,
    });
  } else {
    if (!generated.title.trim() || !generated.text.trim())
      throw Error("文档标题和正文不能为空");
    if (
      generated.assets.some(
        (id) =>
          !step.assets.find((a) => a.id === id)?.mime.startsWith("image/"),
      )
    )
      throw Error("文档只能使用图片素材");
    const old = step.snapshot.documents.find((d) => d.id === action.documentId),
      versionId = uid();
    if (old) step.beforeDocuments = [old];
    const d = {
      id: old?.id || uid(),
      storyId: step.storyId,
      ownerId: actorId,
      kind: action.kind as "note" | "draft",
      title: generated.title,
      text: generated.text,
      assets: generated.assets,
      time: step.time,
      album: "",
      recipientId: action.kind === "draft" ? action.recipientId : "",
      audience: action.audience,
      pinned: old?.pinned || false,
      deleted: false,
      versionId,
      versions: old?.versions || [],
      created: old?.created || now,
      updated: now,
    };
    d.versions = [
      ...d.versions,
      {
        id: versionId,
        title: d.title,
        text: d.text,
        assets: d.assets,
        time: d.time,
        album: "",
        recipientId: d.recipientId,
        audience: d.audience,
        pinned: d.pinned,
        deleted: false,
        created: now,
      },
    ];
    out.documents.push(documentSchema.parse(d));
  }
  return out;
}
