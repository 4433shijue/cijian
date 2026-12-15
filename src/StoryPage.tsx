import { Craft } from "./Studio";
import { RelationsPanel } from "./RelationsPanel";
import { WorkWorldEditor } from "./WorkPage";
import { StoryImageSettings } from "./ImageSettings";
import { lazyPanel } from "./lazy-panel";
import { NovelImagePanel } from "./ImagePanel";
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookOpen,
  ArrowLeft,
  ArrowUpToLine,
  ArrowDownToLine,
  Maximize2,
  Minimize2,
  Send,
  Square,
  Feather,
  Trash2,
  SlidersHorizontal,
  BookMarked,
  ChevronDown,
  ChevronUp,
  Lightbulb,
} from "lucide-react";
import { db, deleteStory, reviseEvent, ensureStoryRounds } from "./db";
import { sharedTimeline } from "./timeline";
import { StoryTheaterSettings } from "./TheaterSettings";
import { chooseInspiration } from "./inspiration";
import { useReadingLayout } from "./reading-layout";
import { useMobileLayout, useMobileViewport } from "./mobile-layout";
import { draftText } from "./output";
import {
  type Role,
  type Story,
  type SceneEvent,
  type ContextReport,
} from "./types";
import { run, stop, isBusy, extractFacts, preview } from "./engine";
import { FirstSceneCoach, StarterCelebration } from "./Onboarding";
import { allStylePresets, resolveStylePreset } from "./style-presets";
import { Modal } from "./Modal";
import { type Notice, date, Avatar, Field, Toggle, Empty } from "./LibraryUi";
import { RoleEditor } from "./CharactersPage";
import {
  EventRawOutput,
  Reference,
  DraftReview,
  EventEditor,
  Memories,
  StoryHealth,
  StoryCastPicker,
} from "./ManuscriptDialogs";

const InspirationAssistant = lazyPanel(() =>
  import("./InspirationAssistant").then((m) => ({
    default: m.InspirationAssistant,
  })),
);
const TheaterPanel = lazyPanel(() =>
  import("./TheaterPanel").then((m) => ({ default: m.TheaterPanel })),
);

const StoryTransfer = lazyPanel(() =>
  import("./TransferPanels").then((m) => ({ default: m.StoryTransfer })),
);
export function StoryPage({
  id,
  notify,
  reading,
  onReadingChange,
}: {
  id: string;
  notify: Notice;
  reading: boolean;
  onReadingChange: (value: boolean) => void;
}) {
  const [localInputs, setLocalInputs] = useState<Record<string, string>>({});

  const storyEnd = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLElement>(null);
  const storyPage = useRef<HTMLDivElement>(null);
  const storyTop = useRef<HTMLDivElement>(null);
  const readerToggle = useRef<HTMLButtonElement>(null);
  const mobile = useMobileLayout();
  useMobileViewport(mobile);
  const s = useLiveQuery(() => db.stories.get(id), [id]);
  const loadedEvents = useLiveQuery(
    async () => {
      // Keep this an indexed getAll: a cursor per row stalls long books on WebKit.
      const rows = await db.events.where("storyId").equals(id).sortBy("seq");
      return rows.filter((e) => e.kind === "novel");
    },
    [id],
  );
  const [pageSize, setPageSize] = useState(40);
  const events = loadedEvents || [];
  const prefs = useLiveQuery(() => db.preferences.get("preferences"), []);
  const [initialReadFirst, setInitialReadFirst] = useState<boolean>();
  useLayoutEffect(() => {
    if (s && loadedEvents && initialReadFirst === undefined)
      setInitialReadFirst(
        !s.draft?.trim() &&
          loadedEvents.some((e) => e.status === "complete" && !e.deleted),
      );
  }, [s, loadedEvents, initialReadFirst]);
  const [layout, changeLayout] = useReadingLayout(id, mobile, initialReadFirst);

  const profiles = useLiveQuery(() => db.profiles.toArray(), []) || [];
  const memories =
    useLiveQuery(
      () => db.memories.where("storyId").equals(id).toArray(),
      [id],
    ) || [];
  const world =
    useLiveQuery(
      () => db.storyWorld.where("storyId").equals(id).toArray(),
      [id],
    ) || [];
  useEffect(() => {
    void ensureStoryRounds(id).catch(() =>
      notify("回合顺序初始化失败，请刷新后重试。"),
    );
  }, [
    id,
    s?.timelineMode,
    s?.autoMemory,
    s?.roles.map((r) => r.id).join(","),
    events.length,
  ]);
  const mode = "novel" as const,
    [panel, setPanel] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState<SceneEvent>(),
    [adopting, setAdopting] = useState<SceneEvent>(),
    [versions, setVersions] = useState<SceneEvent>(),
    [role, setRole] = useState<Role>(),
    [reference, setReference] = useState<ContextReport>(),
    [referenceEvent, setReferenceEvent] = useState<string>(),
    [saveState, setSaveState] = useState("已保存到本机");
  const latestReport = referenceEvent
    ? events.find((e) => e.id === referenceEvent)?.request
    : reference?.archiveIds
      ? reference
      : undefined;
  const resolved = useLiveQuery(
    async () =>
      latestReport
        ? {
            source: latestReport,
            report: await (
              await import("./archive")
            )
              .expand(latestReport)
              .catch(() => null),
          }
        : undefined,
    [latestReport],
  );
  const expandedReport =
    resolved?.source === latestReport ? resolved?.report : undefined;

  useLayoutEffect(() => {
    const page = storyPage.current,
      editor = composer.current;
    if (!page || !editor) return;
    const measure = () => {
      const space = reading
        ? 12
        : editor.offsetHeight +
          (parseFloat(getComputedStyle(editor).bottom) || 0) +
          12;
      page.style.setProperty("--reader-bottom", `${space}px`);
      if (storyEnd.current)
        storyEnd.current.style.scrollMarginBottom = `${space + 60}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(editor);
    window.addEventListener("resize", measure);
    if (mobile) window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      if (mobile) window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [reading, layout.composerCollapsed, mode, !!s, mobile]);
  function toggleReading(value: boolean) {
    const anchor = [
      ...(storyPage.current?.querySelectorAll<HTMLElement>(
        "[data-reading-anchor]",
      ) || []),
    ].find((element) => element.getBoundingClientRect().bottom > 0);
    const top = anchor?.getBoundingClientRect().top;
    onReadingChange(value);
    requestAnimationFrame(() => {
      if (anchor && top !== undefined)
        window.scrollBy({
          top: anchor.getBoundingClientRect().top - top,
          behavior: "instant",
        });
      readerToggle.current?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    if (!reading) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]'))
        toggleReading(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [reading]);
  function jumpTo(end: boolean) {
    if (!end) setPageSize(Number.MAX_SAFE_INTEGER);
    const target = end ? storyEnd.current : storyTop.current;
    target?.scrollIntoView({
      block: end ? "end" : "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  function openComposer() {
    changeLayout({ composerCollapsed: false });
    requestAnimationFrame(() =>
      document.getElementById("story-input")?.focus({ preventScroll: mobile }),
    );
  }

  useEffect(() => {
    setPanel("");
    setEditing(undefined);
    setAdopting(undefined);
    setReference(undefined);
    setReferenceEvent(undefined);
    setBusy(isBusy(id));
  }, [id]);
  async function update(patch: Partial<Story>) {
    setSaveState("保存中…");
    try {
      await db.stories.update(id, patch);
      setSaveState("已保存到本机");
    } catch (e) {
      setSaveState("保存失败，请备份当前输入");
      throw e;
    }
  }
  if (s === undefined)
    return (
      <div className="page">
        <a href="#stories">← 返回故事列表</a>
        <Empty>正在读取故事；如果故事已删除，请返回列表。</Empty>
      </div>
    );
  const inputKey = id + ":" + mode;
  const input = localInputs[inputKey] ?? s.draft;
  const stylePresets = allStylePresets(prefs);
  const selectedStylePreset = resolveStylePreset(s, prefs);

  const generating = busy || isBusy(id);
  function changeInput(value: string) {
    setLocalInputs((current) => ({ ...current, [inputKey]: value }));
    return update({ draft: value });
  }
  async function submit(rewrite?: SceneEvent, styleOnly = false) {
    if (!s) return;
    setBusy(true);
    try {
      await run(id, mode, rewrite?.input || input, rewrite?.id, { styleOnly });
      if (!rewrite)
        setLocalInputs((current) => {
          if (current[inputKey] !== undefined && current[inputKey] !== input)
            return current;
          const next = { ...current };
          delete next[inputKey];
          return next;
        });
      notify("这一刻已保存");
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const actions = (e: SceneEvent) => (
    <div className="event-actions">
      <button disabled={busy || isBusy(id)} onClick={() => setEditing(e)}>
        编辑
      </button>

      <button disabled={busy || isBusy(id)} onClick={() => submit(e)}>
        重写
      </button>

      {e.kind === "novel" && (
        <button
          disabled={busy || isBusy(id)}
          onClick={() => submit(e, true)}
          title="保持事件、台词和停止位置，只使用当前文风预设重新表达"
        >
          仅换文风
        </button>
      )}
      <button onClick={() => setVersions(e)}>版本 {e.versions.length}</button>
      {e.kind === "novel" && (
        <button
          disabled={busy || isBusy(id)}
          onClick={async () => {
            setBusy(true);
            try {
              const n = await extractFacts(e.id);
              notify(`摘录了 ${n} 条事实，请在编辑中指定知情角色`);
            } catch (x) {
              notify(String(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          摘录事实
        </button>
      )}
      {e.request && (
        <button
          onClick={() => {
            setReferenceEvent(e.id);
            setReference(e.request);
          }}
        >
          参考内容
        </button>
      )}
      <button
        disabled={busy || isBusy(id)}
        onClick={async () => {
          if (confirm("隐藏这一条内容？旧版本仍保留，后续内容会标记复核。"))
            await reviseEvent(e.id, e.text, true);
        }}
      >
        删除
      </button>
    </div>
  );
  const readerControls = (
    <nav className="story-reader-controls" aria-label="故事阅读控制">
      <button
        title="回到故事顶部"
        aria-label="回到故事顶部"
        onClick={() => jumpTo(false)}
      >
        <ArrowUpToLine size={18} />
      </button>
      <button
        title="回到故事底部"
        aria-label="回到故事底部"
        onClick={() => jumpTo(true)}
      >
        <ArrowDownToLine size={18} />
      </button>
      <button
        ref={readerToggle}
        title={reading ? "退出沉浸阅读" : "沉浸阅读"}
        aria-pressed={reading}
        onClick={() => toggleReading(!reading)}
      >
        {reading ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        {reading ? "退出阅读" : "沉浸阅读"}
      </button>
      {reading && generating && (
        <button onClick={() => stop(id)} aria-label="停止生成">
          <Square size={16} />
        </button>
      )}
    </nav>
  );
  const visible = events.filter((e) => !e.deleted);

  return (
    <div
      data-paper={s.preferencesV4?.["阅读主题"]}
      ref={storyPage}
      className={"story-page" + (reading ? " story-reading" : "")}
    >
      <div ref={storyTop} className="story-top" aria-hidden="true" />
      <div className="story-tools-toggle">
        {mobile && (
          <>
            <a href="#stories" aria-label="返回书架">
              <ArrowLeft size={20} />
            </a>
            <strong>{s.title}</strong>
          </>
        )}
        <button
          aria-controls="story-tools"
          aria-expanded={!layout.toolbarCollapsed}
          onClick={() =>
            changeLayout({ toolbarCollapsed: !layout.toolbarCollapsed })
          }
        >
          {layout.toolbarCollapsed ? (
            <ChevronDown size={16} />
          ) : (
            <ChevronUp size={16} />
          )}
          {mobile
            ? layout.toolbarCollapsed
              ? "更多"
              : "收起"
            : layout.toolbarCollapsed
              ? "展开功能栏"
              : "收起功能栏"}
        </button>
        {!mobile && layout.toolbarCollapsed && (
          <span className="hint">
            {s.title} · {mode === "novel" ? "正文" : "手机聊天"}
          </span>
        )}
      </div>
      <div id="story-tools" hidden={layout.toolbarCollapsed || reading}>
        <header className="story-heading">
          <div className="row">
            <a
              className="icon-button"
              href="#stories"
              aria-label="返回故事列表"
            >
              <ArrowLeft size={20} />
            </a>
            <div>
              <h1>{s.title}</h1>
              <span className="hint">
                {s.roles.map((r) => r.name).join(" · ")}{" "}
                <span className="save-status">· {saveState}</span>
              </span>
            </div>
          </div>
          <div className="row">
            <button
              data-guide="memory"
              aria-label="故事记忆"
              onClick={() => setPanel("memory")}
            >
              <BookMarked size={18} />
              <span>故事记忆</span>
            </button>
            <button aria-label="故事设置" onClick={() => setPanel("settings")}>
              <SlidersHorizontal size={19} />
            </button>
          </div>
        </header>
        <div className="story-toolbar">
          <button
            onClick={async () => {
              try {
                setReferenceEvent(undefined);
                setReference(await preview(id, mode, input));
              } catch (e) {
                notify(String(e));
              }
            }}
          >
            <BookOpen size={16} />
            本次参考内容
          </button>
          <span className="toolbar-divider" />
          <span className="toolbar-label">当前页面操作</span>
          <span className="toolbar-hint">正文操作会显示在对应段落下方</span>
          <StoryHealth
            story={s}
            events={events}
            memories={memories}
            readyModel={
              !!prefs?.activeProfile &&
              profiles.some((p) => p.id === prefs.activeProfile)
            }
          />
        </div>
        <div className="mode-bar">
          <strong>小说作品</strong>
        </div>
      </div>
      <div style={{ display: "contents" }}>
        {!reading &&
          events.some(
            (event) =>
              event.kind === "novel" &&
              event.status === "complete" &&
              !event.deleted,
          ) && (
            <StarterCelebration
              story={s}
              onContinue={() => {
                openComposer();
              }}
              onChat={() => {
                location.hash = "stories";
              }}
            />
          )}

        <section className={"timeline novel-timeline"} aria-live="polite">
          {mode === "novel" && (
            <div className="opening" data-reading-anchor>
              <span className="eyebrow">PROLOGUE / 故事的起点</span>
              <p>{s.background || "故事还没开始，你可以先写一个瞬间。"}</p>
            </div>
          )}
          {visible.length > pageSize && (
            <div className="older-pages">
              <button onClick={() => setPageSize((n) => n + 40)}>
                载入前 40 回
              </button>
              <button onClick={() => setPageSize(visible.length)}>
                查看全部 {visible.length} 回
              </button>
            </div>
          )}
          {visible.slice(-pageSize).map((e, pos) => {
            const i = Math.max(0, visible.length - pageSize) + pos;

            return (
              <article
                key={e.id}
                data-reading-anchor
                className={
                  e.kind === "novel"
                    ? "prose-event"
                    : "message-event " +
                      (e.speaker === s.player ? "mine" : "theirs")
                }
              >
                {e.kind === "novel" && (
                  <div className="prose-heading">
                    <span className="event-number">
                      {String(i + 1).padStart(2, "0")} / 这一刻
                    </span>
                    {e.status === "complete" && !reading && (
                      <button
                        className="prose-collapse"
                        aria-expanded={!e.collapsed}
                        aria-controls={"prose-body-" + e.id}
                        onClick={async () => {
                          try {
                            await db.events.update(e.id, {
                              collapsed: !e.collapsed,
                            });
                          } catch {
                            notify("折叠状态没能保存，请再试一次。");
                          }
                        }}
                      >
                        {e.collapsed ? (
                          <ChevronDown size={15} />
                        ) : (
                          <ChevronUp size={15} />
                        )}
                        {e.collapsed ? "展开本段" : "折叠本段"}
                      </button>
                    )}
                  </div>
                )}
                {e.review && (
                  <div className="review">
                    {sharedTimeline(s)
                      ? "早期内容已修改。这一条仍会接续使用，可按需调整。"
                      : "早期内容已修改，这一条可能受影响。"}
                    <button
                      onClick={async () => {
                        await db.events.update(e.id, { review: false });
                      }}
                    >
                      {sharedTimeline(s) ? "收起提醒" : "确认沿用"}
                    </button>
                  </div>
                )}
                {e.status === "draft" && (
                  <div className="draft-label">
                    {busy && !e.error
                      ? "正在描绘…"
                      : "未完成草稿 · 不进入正式经历"}
                  </div>
                )}
                {e.kind === "novel" &&
                  e.status === "complete" &&
                  e.collapsed &&
                  !reading && (
                    <p className="prose-preview">{e.text.slice(0, 100)}</p>
                  )}
                <div
                  id={"prose-body-" + e.id}
                  hidden={
                    !reading &&
                    e.kind === "novel" &&
                    e.status === "complete" &&
                    e.collapsed
                  }
                >
                  <p className="event-text">
                    {e.text ||
                      (e.status === "draft" && draftText(e.raw)) ||
                      (busy && !e.error
                        ? "文字正在路上…"
                        : "这次没有收到可显示的文字，可以取回输入后重试。")}
                  </p>
                  {e.acceptedByAuthor && <p className="hint">作者确认采用</p>}
                  {e.warnings?.length ? (
                    <details className="output-advice">
                      <summary>可选检查提醒 · 正文已保存</summary>
                      {e.warnings.map((warning, index) => (
                        <p className="hint" key={index}>
                          {warning}
                        </p>
                      ))}
                    </details>
                  ) : null}

                  {e.error && <p className="error">{e.error}</p>}
                  {e.status === "complete" ? (
                    actions(e)
                  ) : (
                    <div className="row">
                      {e.kind === "novel" &&
                        (e.text.trim() || e.raw.trim()) && (
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={() => setAdopting(structuredClone(e))}
                          >
                            检查并采用
                          </button>
                        )}
                      <button
                        disabled={busy}
                        onClick={() => {
                          changeInput(e.input);
                          openComposer();
                          notify("原输入已放回输入框；草稿仍保留");
                        }}
                      >
                        取回输入
                      </button>
                      <button
                        disabled={busy}
                        onClick={async () => {
                          await db.transaction(
                            "rw",
                            [db.events, db.theaters],
                            async () => {
                              await db.theaters
                                .where("eventId")
                                .equals(e.id)
                                .delete();
                              await db.events.delete(e.id);
                            },
                          );
                        }}
                      >
                        删除草稿
                      </button>
                    </div>
                  )}
                  {e.kind === "novel" &&
                    e.status === "complete" &&
                    (reading || !e.collapsed) && (
                      <NovelImagePanel event={e} readOnly={reading} />
                    )}
                  {e.status === "draft" && (e.raw || e.theater) && (
                    <EventRawOutput event={e} />
                  )}
                  {e.status === "draft" && e.request && (
                    <button
                      onClick={() => {
                        setReferenceEvent(e.id);
                        setReference(e.request);
                      }}
                    >
                      参考内容
                    </button>
                  )}
                  {e.kind === "novel" &&
                    (e.status === "complete" || e.theater) &&
                    (reading || !e.collapsed || e.status === "draft") && (
                      <TheaterPanel key={e.id} event={e} blocked={generating} />
                    )}
                </div>
              </article>
            );
          })}

          {!visible.length && (
            <Empty>
              {mode === "novel"
                ? "写下动作或一句台词，把这一刻交给文字。"
                : "选好彼此的身份，发出第一条消息。"}
            </Empty>
          )}
          <div ref={storyEnd} className="story-end" aria-hidden="true" />
        </section>
        {!reading && !layout.composerCollapsed && mode === "novel" && (
          <FirstSceneCoach
            story={s}
            events={events}
            onExample={(text) => {
              if (!input.trim()) {
                changeInput(text);
                openComposer();
              } else {
                notify("输入框已经有内容，可以参考示例自行调整。");
              }
            }}
          />
        )}
        <section
          ref={composer}
          className={
            "composer" + (layout.composerCollapsed ? " composer-collapsed" : "")
          }
          id="story-composer"
          data-guide="novel-compose"
          hidden={reading}
        >
          <div className="composer-heading">
            {mobile && !reading && readerControls}
            <span className="hint">
              {mobile ? "" : "写下这一刻"}
              {layout.composerCollapsed &&
                (generating
                  ? " · 正在生成…"
                  : input.trim()
                    ? " · 有未发送的输入"
                    : "")}
            </span>
            <button
              aria-expanded={!layout.composerCollapsed}
              aria-controls="story-composer-fields"
              onClick={() =>
                layout.composerCollapsed
                  ? openComposer()
                  : changeLayout({ composerCollapsed: true })
              }
            >
              {layout.composerCollapsed ? (
                <ChevronUp size={15} />
              ) : (
                <ChevronDown size={15} />
              )}
              {layout.composerCollapsed
                ? mobile
                  ? "写下一段"
                  : "展开输入框"
                : "收起输入框"}
            </button>
            {layout.composerCollapsed && generating && (
              <button onClick={() => stop(id)}>
                <Square size={14} />
                停止生成
              </button>
            )}
          </div>
          <div id="story-composer-fields" hidden={layout.composerCollapsed}>
            {mode === "novel" && (
              <details className="writing-preferences">
                <summary>
                  <span className="writing-preferences-label">写作偏好</span>
                  <span
                    className="writing-preferences-style"
                    title={selectedStylePreset?.name || s.style || "自定义文风"}
                  >
                    {selectedStylePreset?.name || s.style || "自定义文风"}
                  </span>
                  <span className="writing-preferences-length">{s.length}</span>
                  <ChevronDown
                    className="writing-preferences-chevron"
                    size={15}
                    aria-hidden="true"
                  />
                </summary>
                <div className="composer-options">
                  <label className="field compact-field">
                    <span>文风预设</span>
                    <select
                      aria-label="文风预设"
                      value={selectedStylePreset?.id || "__custom__"}
                      onChange={(e) => {
                        if (e.target.value === "__custom__")
                          void update({ stylePresetId: "__custom__" });
                        else {
                          const preset = stylePresets.find(
                            (x) => x.id === e.target.value,
                          );
                          if (preset)
                            void update({
                              stylePresetId: preset.id,
                              style: preset.name,
                            });
                        }
                      }}
                    >
                      <option value="__custom__">自定义文风</option>
                      {stylePresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!selectedStylePreset && (
                    <label className="field compact-field">
                      <span>自定义文风</span>
                      <input
                        aria-label="自定义文风"
                        value={s.style}
                        onChange={(e) =>
                          void update({
                            style: e.target.value,
                            stylePresetId: "__custom__",
                          })
                        }
                        placeholder="例如：冷静、短句、少用比喻"
                      />
                    </label>
                  )}
                  <label className="field compact-field">
                    <span>扩写篇幅</span>
                    <select
                      aria-label="扩写篇幅"
                      value={s.length}
                      onChange={(e) => void update({ length: e.target.value })}
                    >
                      {["简短", "适中", "细腻"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <Toggle
                    label="心理描写"
                    value={s.psychology}
                    onChange={(v) => void update({ psychology: v })}
                  />
                </div>
                <Craft story={s} kind="prose" />
                {selectedStylePreset && (
                  <p className="hint writing-preference-description">
                    {selectedStylePreset.description}
                  </p>
                )}
              </details>
            )}
            <textarea
              id="story-input"
              aria-label={mode === "novel" ? "本段动作或台词" : "聊天消息"}
              value={input}
              onChange={(e) => changeInput(e.target.value)}
              placeholder={
                mode === "novel"
                  ? "他把伞递给她，说“拿着”，但没有看她。\n写下发生的事，扩写会停在你给出的最后一刻。"
                  : "可以连续发送多条消息，说完后点「让 TA 回复」……"
              }
              onKeyDown={(e) => {
                if (
                  (e.ctrlKey || e.metaKey) &&
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  !generating
                ) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <footer>
              <button
                onClick={async () => {
                  try {
                    setReferenceEvent(undefined);
                    setReference(await preview(id, mode, input));
                  } catch (e) {
                    notify(String(e));
                  }
                }}
              >
                本次参考内容
              </button>
              {mode === "novel" && (
                <button
                  className="inspiration-trigger"
                  disabled={busy || isBusy(id)}
                  onClick={() => setPanel("inspiration")}
                >
                  <Lightbulb size={16} />
                  灵感小助手
                </button>
              )}

              {generating ? (
                <button className="primary" onClick={() => stop(id)}>
                  <Square size={15} />
                  停止生成
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!input.trim()}
                  onClick={() => submit()}
                >
                  {mode === "novel" ? (
                    <Feather size={16} />
                  ) : (
                    <Send size={16} />
                  )}{" "}
                  扩写这一刻
                </button>
              )}
            </footer>
          </div>
        </section>
        {(!mobile || reading) && readerControls}
      </div>
      {panel === "inspiration" && (
        <Modal title="灵感小助手" onClose={() => setPanel("")}>
          <InspirationAssistant
            story={s}
            blocked={busy || isBusy(id)}
            onClose={() => setPanel("")}
            onChoose={async (text) => {
              try {
                const draft = await chooseInspiration(id, text, input);
                setLocalInputs((current) => ({
                  ...current,
                  [inputKey]: draft,
                }));
                setSaveState("已保存到本机");
                setPanel("");
                openComposer();
                notify("灵感已放进输入框，可以调整后再扩写。");
              } catch {
                notify("输入没能保存，灵感仍保留在窗口里，请重试。");
              }
            }}
          />
        </Modal>
      )}
      {panel === "memory" && (
        <Memories
          s={s}
          mode={mode}
          notify={notify}
          onClose={() => setPanel("")}
        />
      )}{" "}
      {panel === "settings" && (
        <Modal title="这本故事的设定" onClose={() => setPanel("")}>
          <Craft story={s} kind="reading" />
          <RelationsPanel story={s} />
          <Craft story={s} kind="scene" />
          <StoryTheaterSettings story={s} prefs={prefs} update={update} />
          <StoryImageSettings story={s} />
          <WorkWorldEditor story={s} />
          <Field label="故事名字">
            <input
              value={s.title}
              onChange={(e) => update({ title: e.target.value })}
            />
          </Field>
          <Field label="开场背景 · 作者可见">
            <textarea
              value={s.background}
              onChange={(e) => update({ background: e.target.value })}
            />
          </Field>
          <h3>故事中的角色副本</h3>
          {s.roles.map((r) => (
            <div className="row paragraph" key={r.id}>
              <Avatar role={r} />
              <span>{r.name}</span>
              <button onClick={() => setRole(r)}>编辑故事人设</button>
              <button
                onClick={async () => {
                  const original = await db.roles.get(r.sourceId || r.id);
                  if (!original) {
                    notify("角色库原档案已删除");
                    return;
                  }
                  if (
                    confirm(
                      "将故事中的 " + r.name + " 人设替换为角色库当前版本？",
                    )
                  )
                    await update({
                      roles: s.roles.map((x) =>
                        x.id === r.id
                          ? {
                              ...structuredClone(original),
                              id: r.id,
                              sourceId: original.id,
                            }
                          : x,
                      ),
                    });
                }}
              >
                同步角色库
              </button>
            </div>
          ))}
          <StoryCastPicker
            story={s}
            onAdd={async (newRole) => {
              await update({
                roles: [
                  ...s.roles,
                  { ...structuredClone(newRole), sourceId: newRole.id },
                ],
                partner: s.partner || newRole.id,
              });
              notify("角色已带入这本故事");
            }}
          />
          <Field label="绑定世界书">
            {world.map((w) => (
              <Toggle
                key={w.id}
                label={w.title}
                value={s.worldIds.includes(w.id)}
                onChange={(v) =>
                  update({
                    worldIds: v
                      ? [...s.worldIds, w.id]
                      : s.worldIds.filter((id) => id !== w.id),
                  })
                }
              />
            ))}
          </Field>
          <StoryTransfer story={s} notify={notify} />
          <details>
            <summary>已删除的内容（可恢复）</summary>
            {events
              .filter((e) => e.deleted)
              .map((e) => (
                <div key={e.id}>
                  <p>{e.text}</p>
                  <button
                    onClick={() => reviseEvent(e.id, e.text, false, e.facts)}
                  >
                    恢复
                  </button>
                </div>
              ))}
          </details>
          <button
            className="danger"
            disabled={busy || isBusy(id)}
            onClick={async () => {
              if (confirm("永久删除整本故事、版本和记忆？建议先导出备份。")) {
                await deleteStory(id);
                location.hash = "stories";
              }
            }}
          >
            <Trash2 size={16} />
            删除这本故事
          </button>
        </Modal>
      )}
      {role && (
        <RoleEditor
          value={role}
          onClose={() => setRole(undefined)}
          onSave={async (r) => {
            await update({
              roles: s.roles.map((x) => (x.id === r.id ? r : x)),
            });
          }}
        />
      )}
      {editing && (
        <EventEditor
          event={editing}
          story={s}
          onClose={() => setEditing(undefined)}
        />
      )}{" "}
      {adopting && (
        <DraftReview
          key={adopting.id}
          event={adopting}
          onClose={() => setAdopting(undefined)}
          onAdopted={() => {
            setLocalInputs((current) => {
              const next = { ...current };
              if (next[id + ":novel"] === adopting.input)
                delete next[id + ":novel"];
              return next;
            });
            setAdopting(undefined);
            notify("已按你确认的文字采用为正文。");
          }}
        />
      )}
      {versions && (
        <Modal title="版本对照与恢复" onClose={() => setVersions(undefined)}>
          <div className="versions">
            {versions.versions.map((v, i) => (
              <section key={v.id}>
                <h3>
                  版本 {i + 1} · {date(v.created)}
                </h3>
                <p>{v.text}</p>
                {versions.previousRequests?.[v.id] && (
                  <button
                    onClick={() => {
                      setReferenceEvent(undefined);
                      setReference(versions.previousRequests?.[v.id]);
                    }}
                  >
                    查看该版参考内容
                  </button>
                )}
                <button
                  disabled={busy || isBusy(id)}
                  onClick={async () => {
                    await reviseEvent(
                      versions.id,
                      v.text,
                      v.deleted || false,
                      v.facts,
                      versions.versionId,
                    );
                    setVersions(undefined);
                    notify("旧版已恢复为新的当前版本");
                  }}
                >
                  恢复这个版本
                </button>
              </section>
            ))}
          </div>
        </Modal>
      )}
      {reference && (
        <Modal
          title="本次参考内容"
          onClose={() => {
            setReference(undefined);
            setReferenceEvent(undefined);
          }}
        >
          {latestReport && !expandedReport ? (
            <p>
              {expandedReport === null
                ? "参考快照读取失败，正文仍在。"
                : "正在读取参考内容…"}
            </p>
          ) : (
            <Reference
              report={(latestReport && expandedReport) || reference}
              developer={prefs?.developer}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
