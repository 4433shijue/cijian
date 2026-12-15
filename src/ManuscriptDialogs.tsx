import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, RefreshCw, AlertTriangle, CheckCircle2 } from "lucide-react";
import { db, reviseEvent } from "./db";
import { sharedTimeline } from "./timeline";
import {
  memoryInterval,
  memoryReadLimit,
  memoryValid,
  roundLabel,
  selectRoundContext,
} from "./rounds";
import {
  memoryBatches,
  memoryRequestCount,
  scheduleAutomaticMemory,
} from "./round-memory";
import { cacheHitPercent } from "./prefix-cache";
import { draftText, missingQuotes } from "./output";
import {
  uid,
  type Role,
  type Story,
  type SceneEvent,
  type Memory,
  type ContextReport,
} from "./types";
import { stop, isBusy, organizeMemory, adoptDraft } from "./engine";
import { ContextTip } from "./Onboarding";
import { Modal } from "./Modal";
import { type Notice, Field, Toggle, PickRoles, Empty } from "./LibraryUi";
import { lazyPanel } from "./lazy-panel";
export const EventRawOutput = lazyPanel(() =>
  import("./TheaterPanel").then((m) => ({ default: m.EventRawOutput })),
);

export function Reference({
  report,
  developer = false,
}: {
  report: ContextReport;
  developer?: boolean;
}) {
  const hitPercent = cacheHitPercent(report.usage);
  const reuseLabels = {
    first: "本次建立多轮前缀",
    window: "原文窗口已滚动，已移除窗口外原文并重新整理前缀",
    selection: "参考记忆选择改变，已重新整理前缀",
    continued: "已原样保留前轮请求与回复，新内容追加在末尾",
    settings: "设定或模型配置改变，已重新整理前缀",
    history: "历史内容或知情范围改变，已重新整理前缀",
    capacity: "已接近上下文容量，重新整理了历史",
    rewrite: "本次是重写或重试，已按原时间点重新整理",
  };
  return (
    <div>
      <p className="hint">
        本地估算 {report.estimate.toLocaleString()} /{" "}
        {report.limit.toLocaleString()} token
        {report.usage &&
          ` · 服务实际用量 输入 ${report.usage.input ?? "未返回"} / 输出 ${report.usage.output ?? "未返回"}`}
      </p>
      {report.history && (
        <p className="hint">
          {report.history.rounds
            ? `原文窗口 ${report.history.rounds.length} / ${report.history.limit} 回合 · ${roundLabel(report.history.rounds)}，仅统计正文。`
            : "这是升级前保存的参考记录，新请求将采用20回合上限。"}
        </p>
      )}
      {report.memoryContext && (
        <p className="hint">
          本次选中 {report.memoryContext.selected.length} 条记忆
          {report.memoryContext.selectionToken
            ? " · 使用一次性选择"
            : ` · 自动读取上限 ${report.memoryContext.automaticLimit} 条`}
          。
          {report.memoryContext.gaps.length > 0 &&
            ` ${roundLabel(report.memoryContext.gaps)}未被所选记忆完整覆盖。`}
        </p>
      )}
      {report.materialTokens && (
        <p className="hint">
          本地分项估算 · 设定 {report.materialTokens.settings} · 记忆{" "}
          {report.materialTokens.memories} · 原文{" "}
          {report.materialTokens.history} · 规则与本次输入{" "}
          {report.materialTokens.task} token
        </p>
      )}
      {developer && (
        <div className="reference-metrics">
          <p>
            缓存命中{" "}
            {report.usage?.cachedInput === undefined
              ? "服务未返回"
              : `${report.usage.cachedInput.toLocaleString()} token`}
            {hitPercent === undefined ? "" : ` · 命中率 ${hitPercent}%`}
          </p>
          <p>
            缓存未命中{" "}
            {report.usage?.uncachedInput === undefined
              ? "服务未返回"
              : `${report.usage.uncachedInput.toLocaleString()} token`}
          </p>
          <p>
            缓存写入{" "}
            {report.usage?.cacheWriteInput === undefined
              ? "服务未返回"
              : `${report.usage.cacheWriteInput.toLocaleString()} token`}{" "}
            · 请求耗时{" "}
            {report.durationMs === undefined
              ? "暂无记录"
              : `${(report.durationMs / 1000).toFixed(1)} 秒`}
          </p>
          {report.prefixReuse && (
            <p>
              {reuseLabels[report.prefixReuse.state]}
              {report.prefixReuse.retainedMessages > 0 &&
                `（${report.prefixReuse.retainedMessages} 条请求消息）`}
              。
            </p>
          )}
          <p className="hint">
            命中统计来自本次接口响应。DeepSeek 命中率按命中 /（命中 +
            未命中）计算；未命中不代表缓存写入。保留前缀不等于服务已命中，缓存建立与过期由服务管理。
          </p>
        </div>
      )}
      <h3>实际带入 {report.included.length} 项</h3>
      {report.included.map((m) => (
        <details key={m.id}>
          <summary>
            {m.label}
            {m.mandatory ? " · 必读" : ""}
          </summary>
          <pre>{m.text}</pre>
        </details>
      ))}
      <h3>因容量省略 {report.omitted.length} 项</h3>
      {report.omitted.map((m) => (
        <details key={m.id}>
          <summary>{m.label}</summary>
          <pre>{m.text}</pre>
        </details>
      ))}
      {developer && (
        <details>
          <summary>最终请求文本（不含密钥）</summary>
          <pre>
            {report.messages
              ? JSON.stringify(report.messages, null, 2)
              : report.system + "\n\n" + report.user}
          </pre>
        </details>
      )}
    </div>
  );
}
export function DraftReview({
  event,
  onClose,
  onAdopted,
}: {
  event: SceneEvent;
  onClose: () => void;
  onAdopted: () => void;
}) {
  const [text, setText] = useState(event.text || draftText(event.raw));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const prefs = useLiveQuery(() => db.preferences.get("preferences"), []);
  const missing = prefs?.dialogueCheck ? missingQuotes(event.input, text) : [];
  return (
    <Modal
      title="检查草稿并采用"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <p>
        请先读一遍，按你的想法修改。确认后，这段文字会成为正式正文，供后续生成参考。
      </p>
      {event.rewriteOf && (
        <p className="review">
          这是一份重写草稿，采用后将替换对应原文，并保留旧版本。后续经历会标记为待复核。
        </p>
      )}
      <p className="error">
        {event.error || "这次生成没有完整通过检查，请确认文字是否完整。"}
      </p>
      <details>
        <summary>查看本次输入</summary>
        <pre>{event.input}</pre>
      </details>
      <label className="field">
        <span>准备采用的正文</span>
        <textarea
          className="long-text"
          value={text}
          disabled={saving}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {missing.length > 0 && (
        <div className="review">
          <p>
            以下台词仍可能被改动或遗漏。你可以补回，也可以按当前文字确认采用。
          </p>
          {missing.map((q, i) => (
            <p key={i}>「{q}」</p>
          ))}
        </div>
      )}
      <EventRawOutput event={event} />
      <p className="hint">
        采用操作不会调用
        AI。角色知情事实先留空，可以之后用「摘录事实」整理并确认。
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button
          className="primary"
          disabled={saving || !text.trim()}
          onClick={async () => {
            setSaving(true);
            setError("");
            try {
              await adoptDraft(event.id, text, event.versionId, event.raw);
              onAdopted();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "正在采用…" : "我同意，采用为正文"}
        </button>
        <button disabled={saving} onClick={onClose}>
          先保留草稿
        </button>
      </div>
    </Modal>
  );
}
export function EventEditor({
  event,
  story,
  onClose,
}: {
  event: SceneEvent;
  story: Story;
  onClose: () => void;
}) {
  const [text, setText] = useState(event.text),
    [facts, setFacts] = useState(structuredClone(event.facts));
  const [visibility, setVisibility] = useState(event.visibility || "inherit");
  const [error, setError] = useState("");
  return (
    <Modal title="修改这一刻" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await reviseEvent(
              event.id,
              text,
              false,
              facts.filter((f) => f.quote.trim() && text.includes(f.quote)),
              event.versionId,
              visibility,
            );
            onClose();
          } catch (error) {
            setError(String(error));
          }
        }}
      >
        <p className="hint">
          旧版本与后文都会保留。只调整知情范围不会把后文全部标为待复核。
        </p>
        <Field label="正文 / 消息">
          <textarea
            className="long-text"
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        {event.kind === "novel" && (
          <>
            <Field label="本段的角色知情范围">
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as typeof visibility)
                }
              >
                <option value="inherit">
                  跟随故事设置
                  {sharedTimeline(story) ? " · 参考普通正文" : " · 严格知情"}
                </option>
                <option value="author">私密段落 · 仅作者可见</option>
                <option value="facts">仅共享下方授权的事实</option>
              </select>
            </Field>
            <p className="hint">
              设置角色能够知道哪些内容，用于本作品的角色视角与记忆。含秘密或内心独白的段落可设为私密。
            </p>
            <details
              open={
                visibility === "facts" ||
                (!sharedTimeline(story) && visibility === "inherit")
              }
            >
              <summary>高级 · 角色可知的事实摘录</summary>
              <h3>角色可知的事实摘录</h3>
              <p className="hint">
                选择“仅共享下方授权的事实”或使用严格知情模式时，以下授权控制本段的角色知情范围。摘录必须逐字来自正文。
              </p>
              {facts.map((f, i) => (
                <div className="paragraph" key={f.id}>
                  <Field label="原文摘录">
                    <textarea
                      value={f.quote}
                      onChange={(e) =>
                        setFacts(
                          facts.map((x, j) =>
                            i === j
                              ? {
                                  ...x,
                                  quote: e.target.value,
                                  text: e.target.value,
                                }
                              : x,
                          ),
                        )
                      }
                    />
                  </Field>
                  {!text.includes(f.quote) && (
                    <p className="error">摘录不在原文中，保存时不会采用。</p>
                  )}
                  <span className="hint">
                    {f.knownBy.length ? "以下角色知道" : "仅作者可见"}
                  </span>
                  <PickRoles
                    roles={story.roles}
                    selected={f.knownBy}
                    onChange={(knownBy) =>
                      setFacts(
                        facts.map((x, j) => (i === j ? { ...x, knownBy } : x)),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setFacts(facts.filter((_, j) => i !== j))}
                  >
                    移除摘录
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setFacts([
                    ...facts,
                    { id: uid(), text: "", quote: "", knownBy: [] },
                  ])
                }
              >
                <Plus size={16} />
                添加原文摘录
              </button>
            </details>
          </>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary" type="submit">
          保存新版本
        </button>
      </form>
    </Modal>
  );
}
export function Memories({
  s,
  mode,
  notify,
  onClose,
}: {
  s: Story;
  mode: "novel" | "chat";
  notify: Notice;
  onClose: () => void;
}) {
  const items =
    useLiveQuery(
      () => db.memories.where("storyId").equals(s.id).toArray(),
      [s.id],
    ) || [];
  const events =
    useLiveQuery(
      () => db.events.where("storyId").equals(s.id).toArray(),
      [s.id],
    ) || [];
  const prefs = useLiveQuery(() => db.preferences.get("preferences"), []) || {
    id: "preferences" as const,
    activeProfile: "",
    developer: false,
    prompts: {},
  };
  const profile = useLiveQuery(
    () => db.profiles.get(prefs.activeProfile),
    [prefs.activeProfile],
  );
  const [viewMode, setViewMode] = useState(mode);
  const [showLegacy, setShowLegacy] = useState(false);
  const [localChoice, setLocalChoice] = useState<Story["memorySelection"]>();
  useEffect(() => {
    if (localChoice && s.memorySelection?.token === localChoice.token)
      setLocalChoice(undefined);
  }, [s.memorySelection?.token, localChoice?.token]);
  const selection = selectRoundContext(
    { ...s, memorySelection: localChoice || s.memorySelection },
    events.filter((e) => e.kind === "novel"),
    items,
    prefs,
    viewMode === "chat" ? s.partner : undefined,
  );
  const selectedIds = selection.selected.map((m) => m.id);
  const batches = memoryBatches(s, events, items, prefs, true);
  const requests = memoryRequestCount(s, batches, prefs, profile);
  async function toggleMemory(id: string, checked: boolean) {
    const ids = checked
      ? [...new Set([...selectedIds, id])]
      : selectedIds.filter((x) => x !== id);
    const choice = { token: uid(), ids };
    setLocalChoice(choice);
    try {
      await db.stories.update(s.id, { memorySelection: choice });
    } catch (error) {
      setLocalChoice((current) =>
        current?.token === choice.token ? undefined : current,
      );
      throw error;
    }
  }
  const [editing, setEditing] = useState<Memory>();
  const [mergedIds, setMergedIds] = useState<string[]>([]);
  const [tab, setTab] = useState<"memory" | "facts">("memory");
  useEffect(() => setMergedIds([]), [editing?.id]);
  const [busy, setBusy] = useState(false);
  const facts = events
    .filter(
      (event) =>
        event.kind === "novel" && event.status === "complete" && !event.deleted,
    )
    .flatMap((event) => event.facts.map((fact) => ({ event, fact })));
  async function accept(m: Memory) {
    const valid = m.sources.every((src) => {
      const e = events.find((x) => x.id === src.id);
      return (
        e &&
        !e.deleted &&
        e.status === "complete" &&
        e.versionId === src.versionId
      );
    });
    if (!valid) {
      notify("来源已改变，请重新提炼，不能直接确认旧记忆。");
      return;
    }
    await db.memories.put({
      ...m,
      status: "accepted",
    });
    notify("记忆已确认，将按知情范围带入后续生成");
  }
  return (
    <Modal title="记忆中心" onClose={onClose}>
      <div className="memory-tabs" role="tablist" aria-label="记忆中心分类">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "memory"}
          className={tab === "memory" ? "active" : ""}
          onClick={() => setTab("memory")}
        >
          故事记忆 ({items.filter((item) => item.status !== "ignored").length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "facts"}
          className={tab === "facts" ? "active" : ""}
          onClick={() => setTab("facts")}
        >
          原文事实 ({facts.length})
        </button>
      </div>
      {tab === "memory" ? (
        <>
          <ContextTip id="memory" title="回合记忆，按需带入">
            <p>
              每 {memoryInterval(prefs)} 回合自动提炼一段连贯小结，默认读取最近{" "}
              {memoryReadLimit(prefs)}{" "}
              条可用记忆。近期原文合计最多20回；更早的经历通过记忆衔接。
            </p>
          </ContextTip>
          <div className="row">
            <Field label="查看下次参考记忆">
              <select
                value={viewMode}
                onChange={(e) =>
                  setViewMode(e.target.value as "novel" | "chat")
                }
              >
                <option value="novel">正文</option>
                <option value="chat">当前角色聊天</option>
              </select>
            </Field>
            <button
              disabled={!s.memorySelection}
              onClick={() =>
                db.stories.update(s.id, { memorySelection: undefined })
              }
            >
              恢复默认选择
            </button>
          </div>
          <p className="hint" role="status">
            下次将带入 {selectedIds.length} 条记忆。
            {s.memorySelection
              ? "已临时调整：下一次成功采用正文后恢复默认；失败或取消会保留。"
              : "正在使用自动选择。勾选可临时增减，仅影响下一次正文；角色手机使用默认数量，不消耗勾选。"}
          </p>
          {selection.gaps.length > 0 && (
            <p className="hint">
              {roundLabel(selection.gaps)}
              未被所选记忆完整覆盖；可勾选已有记忆或一键补齐。
            </p>
          )}
          <div className="row">
            <button
              disabled={busy || isBusy(s.id) || !batches.length}
              className="primary"
              onClick={async () => {
                setBusy(true);
                try {
                  await organizeMemory(s.id);
                  notify("回合记忆已补齐。");
                } catch (e) {
                  notify(String(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RefreshCw size={16} />
              {busy || s.memoryState === "running"
                ? "记忆整理中…"
                : "一键补齐回合记忆"}
            </button>
            {(busy || s.memoryState === "running") && (
              <button onClick={() => stop(s.id)}>停止整理</button>
            )}
          </div>
          <p className="hint">
            待整理 {roundLabel(batches.flatMap((b) => b.rounds))} ·{" "}
            {batches.length} 批 ·{" "}
            {requests === undefined
              ? "当前容量不足，请调整接口设置"
              : `预计至少 ${requests} 次请求`}
            。分批合并可能增加请求；关闭页面或停止后，已完成批次保留。
          </p>
          {s.memoryError && (
            <p className="error">{s.memoryError} 写作仍可继续。</p>
          )}
          <details>
            <summary>自动记忆设置</summary>
            <Toggle
              label="自动提炼回合记忆（页面打开时运行）"
              value={s.autoMemory}
              onChange={async (v) => {
                await db.stories.update(s.id, { autoMemory: v });
                if (v) scheduleAutomaticMemory(s.id);
              }}
            />
            <p className="hint">
              提炼频率和自动读取数量可在设置的开发者模式中修改。已被重写或删除的来源不会继续使用。
            </p>
          </details>
          {items.some((m) => m.automatic) && (
            <Toggle
              label="显示旧版自动摘记（不自动带入）"
              value={showLegacy}
              onChange={setShowLegacy}
            />
          )}
          {items
            .filter(
              (m) => m.status !== "ignored" && (!m.automatic || showLegacy),
            )
            .sort(
              (a, b) =>
                Math.max(0, ...(b.rounds || [])) -
                  Math.max(0, ...(a.rounds || [])) || b.created - a.created,
            )
            .map((m) => (
              <article className="memory-card" key={m.id}>
                <h3>
                  {m.kind === "round"
                    ? `${roundLabel(m.rounds || [])}记忆`
                    : m.automatic
                      ? "旧版自动摘记"
                      : "故事记忆"}
                </h3>
                <label className="memory-select">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(m.id)}
                    disabled={!selection.eligible.some((x) => x.id === m.id)}
                    onChange={(e) =>
                      void toggleMemory(m.id, e.target.checked).catch(() =>
                        notify("记忆选择保存失败，请重试。"),
                      )
                    }
                  />
                  下次带入这条记忆
                </label>
                {!selectedIds.includes(m.id) && (
                  <p className="hint">
                    {selection.eligible.some((x) => x.id === m.id)
                      ? "未自动选择：近期原文已覆盖，或超出自动读取数量；可手动勾选。"
                      : "不参与当前请求：旧摘记、来源失效、待确认或当前角色不可知。"}
                  </p>
                )}
                <span className="tag">
                  {
                    {
                      candidate: "待确认",
                      accepted: "已记住",
                      invalid: "来源已改变 · 候选失效",
                      review: "需要复核 · 暂停使用",
                      ignored: "已忽略",
                    }[m.status]
                  }
                </span>
                {m.automatic && <span className="tag">自动摘记</span>}
                <p>{m.text}</p>
                <p className="hint">
                  {m.knownBy.length
                    ? m.knownBy
                        .map((id) => s.roles.find((r) => r.id === id)?.name)
                        .join("、") + " 可知"
                    : "仅作者可见"}
                </p>
                <details>
                  <summary>查看来源（{m.sources.length}）</summary>
                  {m.sources.map((src) => (
                    <blockquote key={src.id}>
                      {events
                        .find((e) => e.id === src.id)
                        ?.versions.find((v) => v.id === src.versionId)?.text ||
                        "原版本不存在"}
                    </blockquote>
                  ))}
                </details>
                <div className="row">
                  <button onClick={() => setEditing(m)}>修改 / 知情范围</button>
                  {!m.automatic &&
                    m.status !== "accepted" &&
                    memoryValid({ ...m, status: "accepted" }, s, events) && (
                      <button onClick={() => accept(m)}>确认记忆</button>
                    )}
                  <button
                    onClick={async () => {
                      await db.memories.update(m.id, { status: "ignored" });
                    }}
                  >
                    忽略
                  </button>
                </div>
              </article>
            ))}
          {!items.length && (
            <Empty>聊一会儿，或者写下几个片段，再来整理吧。</Empty>
          )}
          {editing && (
            <div className="inline-editor">
              <h3>编辑记忆</h3>
              <textarea
                value={editing.text}
                onChange={(e) =>
                  setEditing({ ...editing, text: e.target.value })
                }
              />
              <PickRoles
                roles={s.roles}
                selected={editing.knownBy}
                onChange={(knownBy) => setEditing({ ...editing, knownBy })}
              />
              <Field label="作用范围">
                <select
                  value={editing.scope}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      scope: e.target.value as Memory["scope"],
                    })
                  }
                >
                  <option value="story">当前故事</option>
                  <option value="roles">知情角色</option>
                </select>
              </Field>
              <Field label="合并到另一条记忆（可选）">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const target = items.find((m) => m.id === e.target.value);
                    if (target)
                      setMergedIds((ids) => [...new Set([...ids, target.id])]);
                    if (target)
                      setEditing({
                        ...editing,
                        text: target.text + "\n" + editing.text,
                        rounds: [
                          ...new Set([
                            ...(target.rounds || []),
                            ...(editing.rounds || []),
                          ]),
                        ].sort((a, b) => a - b),
                        batchRounds: [
                          ...new Set([
                            ...(target.batchRounds || []),
                            ...(editing.batchRounds || []),
                          ]),
                        ].sort((a, b) => a - b),
                        sources: [...target.sources, ...editing.sources].filter(
                          (x, i, a) => a.findIndex((y) => y.id === x.id) === i,
                        ),
                        knownBy: editing.knownBy.filter((id) =>
                          target.knownBy.includes(id),
                        ),
                      });
                  }}
                >
                  <option value="">选择内容合并到当前候选</option>
                  {items
                    .filter(
                      (m) =>
                        m.id !== editing.id &&
                        m.status !== "invalid" &&
                        m.status !== "ignored",
                    )
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.text.slice(0, 45)}
                      </option>
                    ))}
                </select>
              </Field>
              <button
                className="primary"
                onClick={async () => {
                  await db.transaction("rw", db.memories, async () => {
                    await db.memories.put({
                      ...editing,
                      automatic: false,
                      status:
                        sharedTimeline(s) &&
                        editing.status === "accepted" &&
                        !mergedIds.length
                          ? "accepted"
                          : editing.status === "accepted" || mergedIds.length
                            ? "review"
                            : editing.status,
                    });
                    for (const id of mergedIds)
                      await db.memories.update(id, { status: "ignored" });
                  });
                  setEditing(undefined);
                }}
              >
                保存修改
              </button>
              <button onClick={() => setEditing(undefined)}>取消</button>
            </div>
          )}
        </>
      ) : (
        <section className="fact-center">
          <p className="hint">
            这里用于严格知情模式和单段权限微调。参考普通正文模式下，普通正文无需逐条摘录或授权；私密段落可在原文编辑中单独设置。
          </p>
          {facts.map(({ event, fact }) => (
            <article className="memory-card" key={fact.id}>
              <span className="tag">正文第 {event.seq} 段</span>
              <p>{fact.quote}</p>
              <p className="hint">
                {fact.knownBy.length
                  ? fact.knownBy
                      .map((id) => s.roles.find((role) => role.id === id)?.name)
                      .join("、") + " 可知"
                  : "仅作者可见"}
              </p>
              <p className="hint">
                请在对应正文段落的「编辑」中修改摘录和知情范围。
              </p>
            </article>
          ))}
          {!facts.length && (
            <Empty>先写下一段正文，再从段落中摘录可核对的事实。</Empty>
          )}
        </section>
      )}
    </Modal>
  );
}
export function StoryHealth({
  story,
  events,
  memories,
  readyModel,
}: {
  story: Story;
  events: SceneEvent[];
  memories: Memory[];
  readyModel: boolean;
}) {
  const issues = [
    !readyModel && "还没有选用可用的模型接口",
    !story.roles.length && "故事还没有角色",
    events.filter((event) => event.status === "draft" && !event.deleted)
      .length > 0 &&
      `有 ${events.filter((event) => event.status === "draft" && !event.deleted).length} 条未完成草稿`,
    !sharedTimeline(story) &&
      events.filter((event) => event.review && !event.deleted).length > 0 &&
      `有 ${events.filter((event) => event.review && !event.deleted).length} 段内容待复核`,
    memories.filter(
      (memory) => memory.status === "review" || memory.status === "invalid",
    ).length > 0 &&
      `有 ${memories.filter((memory) => memory.status === "review" || memory.status === "invalid").length} 条记忆需要处理`,
    story.memoryState === "failed" && "故事记忆上次整理失败",
  ].filter(Boolean) as string[];
  return (
    <details className="story-health">
      <summary>
        {issues.length ? (
          <AlertTriangle size={15} />
        ) : (
          <CheckCircle2 size={15} />
        )}
        故事状态 {issues.length ? `· ${issues.length} 项待处理` : "· 当前正常"}
      </summary>
      {issues.length ? (
        <ul>
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : (
        <p className="hint">没有发现待复核草稿、失效记忆或连接问题。</p>
      )}
    </details>
  );
}
export function StoryCastPicker({
  story,
  onAdd,
}: {
  story: Story;
  onAdd: (role: Role) => Promise<void>;
}) {
  const roles = useLiveQuery(() => db.roles.toArray(), []) || [];
  const [adding, setAdding] = useState(false);
  const available = roles.filter(
    (role) => !story.roles.some((r) => (r.sourceId || r.id) === role.id),
  );
  return (
    <div className="story-add-cast">
      <h3>带入另一位角色</h3>
      {available.length ? (
        <div className="pick-roles">
          {available.map((role) => (
            <button
              key={role.id}
              disabled={adding}
              onClick={async () => {
                setAdding(true);
                try {
                  await onAdd(role);
                } finally {
                  setAdding(false);
                }
              }}
            >
              <Plus size={15} />
              {role.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="hint">
          角色库中的角色都已在这里。可以先到
          <a href="#roles">「角色」页添加一位</a>，再回来带入。
        </p>
      )}
    </div>
  );
}
