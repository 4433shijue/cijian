import { RoleImageFields } from "./ImageSettings";
import { lazyPanel } from "./lazy-panel";
import { useState, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Feather, Trash2 } from "lucide-react";
import { db } from "./db";
import { loadRoleDraft, saveRoleDraft, saveCreatedRole } from "./role-draft";
import { uid, paragraphs, type Role } from "./types";
import { Modal } from "./Modal";
import { type Notice, Avatar, Field, Toggle } from "./LibraryUi";

const RoleCompletionAssistant = lazyPanel(() =>
  import("./RoleGenerator").then((m) => ({ default: m.RoleGenerator })),
);
export function RoleEditor({
  value,
  onSave,
  onClose,
  onDraftChange,
  onComplete,
}: {
  value: Role;
  onSave: (r: Role) => Promise<void>;
  onClose: () => void;
  onDraftChange?: (r: Role) => Promise<unknown>;
  onComplete?: (r: Role) => void;
}) {
  const [r, setR] = useState(() => structuredClone(value));
  const current = useRef(r);
  const revision = useRef(0);
  const submitting = useRef(false);
  const pendingFiles = useRef(0);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [draftStatus, setDraftStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const update = (patch: Partial<Role> | ((role: Role) => Partial<Role>)) => {
    if (submitting.current) return;
    const next = {
      ...current.current,
      ...(typeof patch === "function" ? patch(current.current) : patch),
    };
    current.current = next;
    setR(next);
    setError("");
    if (onDraftChange) {
      const edit = ++revision.current;
      setDraftStatus("saving");
      onDraftChange(next).then(
        () => {
          if (edit === revision.current) setDraftStatus("saved");
        },
        () => {
          if (edit === revision.current) setDraftStatus("error");
        },
      );
    }
  };
  const readFile = async (file: File, avatar = false) => {
    pendingFiles.current += 1;
    setReading(true);
    setError("");
    try {
      if (avatar) {
        if (!file.type.startsWith("image/")) throw Error("请选择图片");
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.onabort = () => reject(Error("图片读取已中断"));
          reader.readAsDataURL(file);
        });
        update({ avatar: data });
      } else {
        const persona = await file.text();
        update((latest) => ({
          persona,
          paragraphs: paragraphs(persona, latest.paragraphs),
        }));
      }
    } catch {
      setError("文件没能读取，请重新选择。已填写的内容仍在这里。");
    } finally {
      pendingFiles.current -= 1;
      setReading(pendingFiles.current > 0);
    }
  };
  return (
    <Modal
      title={"角色档案 · " + (value.name || "新朋友")}
      onClose={() => {
        if (!submitting.current && !pendingFiles.current) onClose();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (submitting.current || pendingFiles.current) return;
          submitting.current = true;
          setBusy(true);
          setError("");
          try {
            await onSave({ ...current.current, updated: Date.now() });
            onClose();
          } catch {
            setError("角色没能保存，请重试。填写的内容和已有草稿都会保留。");
          } finally {
            submitting.current = false;
            setBusy(false);
          }
        }}
      >
        {onDraftChange && (
          <p
            className={
              draftStatus === "error" ? "error" : "hint role-draft-status"
            }
            role={draftStatus === "error" ? "alert" : "status"}
          >
            {draftStatus === "saving"
              ? "正在保存草稿…"
              : draftStatus === "saved"
                ? "草稿已自动保存，关闭后可继续填写。保存角色后会清除这份草稿。"
                : draftStatus === "error"
                  ? "草稿暂时没能保存，请先不要关闭窗口，可以点击「保存角色」重试。"
                  : "输入会自动保存为草稿，关闭后可继续填写。保存角色后，下次创建会从空白开始。"}
          </p>
        )}
        <fieldset className="role-editor-fields" disabled={busy}>
          {onComplete && (
            <div className="role-completion-entry">
              <nav className="workshop-modes" aria-label="写角色卡方式">
                <button type="button" aria-current="page">
                  自己写
                </button>
                <button
                  type="button"
                  disabled={busy || reading}
                  onClick={() => onComplete(current.current)}
                >
                  <Feather size={16} />
                  陪我捏角色
                </button>
              </nav>
              <span className="hint">
                写了一半也可以切过去，带着已有设定继续聊。
              </span>
            </div>
          )}
          <div className="role-top">
            <Avatar role={r} size={68} />
            <Field label="头像">
              <input
                type="file"
                accept="image/*"
                disabled={reading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void readFile(f, true);
                  e.target.value = "";
                }}
              />
            </Field>
          </div>
          <Field label="名字">
            <input
              required
              value={r.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </Field>
          <Field label="公开简介 · 其他角色可以看到">
            <textarea
              value={r.bio}
              onChange={(e) => update({ bio: e.target.value })}
            />
          </Field>
          <RoleImageFields
            role={r}
            onChange={update}
            onBusyChange={(v) => {
              pendingFiles.current += v ? 1 : -1;
              setReading(pendingFiles.current > 0);
            }}
          />
          <Field label="导入 TXT / Markdown 人设">
            <input
              type="file"
              accept=".txt,.md,.markdown,text/plain,text/markdown"
              disabled={reading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void readFile(f);
                e.target.value = "";
              }}
            />
          </Field>
          <Field label="完整人设 · 原文完整保存">
            <textarea
              className="long-text"
              value={r.persona}
              onChange={(e) =>
                update({
                  persona: e.target.value,
                  paragraphs: paragraphs(e.target.value, r.paragraphs),
                })
              }
              placeholder="自由书写，以空行分段。私密内容默认不向其他角色公开。"
            />
          </Field>
          <p className="hint">
            {r.persona.length.toLocaleString()} 字符 ·
            不设输入字数门槛。每次必读仍受模型容量限制。
          </p>
          <details>
            <summary>逐段设置必读 / 公开（{r.paragraphs.length} 段）</summary>
            {r.paragraphs.map((p, i) => (
              <div className="paragraph" key={p.id}>
                <p>{p.text}</p>
                <Toggle
                  label="每次必读"
                  value={p.pin}
                  onChange={(v) =>
                    update({
                      paragraphs: r.paragraphs.map((x, j) =>
                        j === i ? { ...x, pin: v } : x,
                      ),
                    })
                  }
                />
                <Toggle
                  label="对其他角色公开"
                  value={p.public}
                  onChange={(v) =>
                    update({
                      paragraphs: r.paragraphs.map((x, j) =>
                        j === i ? { ...x, public: v } : x,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </details>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button disabled={busy || reading} className="primary" type="submit">
            {busy ? "保存中…" : reading ? "正在读取文件…" : "保存角色"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
export function RolesPage({ notify }: { notify: Notice }) {
  const roles = useLiveQuery(() => db.roles.toArray(), []) || [];
  const [editing, setEditing] = useState<{ role: Role; creating: boolean }>();
  const [opening, setOpening] = useState(false);
  const [completion, setCompletion] = useState<{
    source?: string;
    guided?: boolean;
    name?: string;
    draftRoleId?: string;
    sessionId?: string;
  }>();
  const [guidedSession, setGuidedSession] = useState<{
    roleId: string;
    id: string;
  }>();
  const openGuided = (role: Role) => {
    setEditing({ role, creating: true });
    setCompletion({
      guided: true,
      name: role.name,
      draftRoleId: role.id,
      sessionId:
        guidedSession?.roleId === role.id ? guidedSession.id : undefined,
      source: [
        role.name ? `人物名字：${role.name}` : "",
        role.bio ? `公开简介：\n${role.bio}` : "",
        role.persona ? `完整人设：\n${role.persona}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    });
  };
  return (
    <div className="page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">PEOPLE BETWEEN THE PAGES</span>
          <h1>与你相遇的人</h1>
          <p>名字之外，他们还有许多没说出口的事情。</p>
        </div>
        <div className="roles-heading-actions">
          <button onClick={() => setCompletion({})}>
            <Feather size={17} />
            帮我补全
          </button>
          <button
            disabled={opening}
            onClick={async () => {
              setOpening(true);
              try {
                const role = (await loadRoleDraft()) || {
                  id: uid(),
                  name: "",
                  bio: "",
                  persona: "",
                  avatar: "",
                  paragraphs: [],
                  updated: Date.now(),
                };
                await saveRoleDraft(role);
                openGuided(role);
              } catch {
                notify("角色草稿暂时没能读取，请重试。");
              } finally {
                setOpening(false);
              }
            }}
          >
            <Feather size={17} />
            陪我捏角色
          </button>
          <button
            className="primary"
            disabled={opening}
            onClick={async () => {
              setOpening(true);
              try {
                const draft = await loadRoleDraft();
                setEditing({
                  creating: true,
                  role: draft || {
                    id: uid(),
                    name: "",
                    bio: "",
                    persona: "",
                    avatar: "",
                    paragraphs: [],
                    updated: Date.now(),
                  },
                });
              } catch {
                notify("角色草稿暂时没能读取，请重试，已有草稿不会被覆盖。");
              } finally {
                setOpening(false);
              }
            }}
          >
            <Plus size={18} />
            添加角色
          </button>
        </div>
      </header>
      <div className="role-grid">
        {roles.map((r) => (
          <article className="role-card" key={r.id}>
            <div className="role-banner" />
            <Avatar role={r} size={76} />
            <h2>{r.name}</h2>
            <p>{r.bio || "这位朋友还没有写下简介。"}</p>
            <div className="card-actions">
              <button onClick={() => setEditing({ role: r, creating: false })}>
                翻开档案
              </button>
              <button
                aria-label={"删除" + r.name}
                onClick={async () => {
                  if (
                    confirm(
                      "删除角色库中的 " + r.name + "？已建立的故事副本会保留。",
                    )
                  ) {
                    await db.roles.delete(r.id);
                    notify("角色库档案已删除，故事中的副本仍在。");
                  }
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {editing && !completion && (
        <RoleEditor
          value={editing.role}
          onDraftChange={editing.creating ? saveRoleDraft : undefined}
          onComplete={
            editing.creating
              ? (role) => {
                  void saveRoleDraft(role)
                    .then(() => openGuided(role))
                    .catch(() =>
                      notify("角色草稿暂时没能保存，请重试，当前输入仍在。"),
                    );
                }
              : undefined
          }
          onClose={() => setEditing(undefined)}
          onSave={async (r) => {
            if (editing.creating) await saveCreatedRole(r);
            else await db.roles.put(r);
            notify("角色已保存");
          }}
        />
      )}
      {completion && (
        <RoleCompletionAssistant
          initialSource={completion.source}
          guided={completion.guided}
          initialName={completion.name}
          draftRoleId={completion.draftRoleId}
          sessionId={completion.sessionId}
          onSession={
            completion.guided
              ? (id) =>
                  setGuidedSession({ roleId: completion.draftRoleId!, id })
              : undefined
          }
          onManual={
            completion.guided ? () => setCompletion(undefined) : undefined
          }
          onUseCard={
            completion.guided
              ? async (card) => {
                  const previous = editing?.role;
                  const persona = card.sections
                    .map((s) => `${s.title}\n${s.content}`)
                    .join("\n\n");
                  const role: Role = {
                    ...previous,
                    id: previous?.id || uid(),
                    name: card.name,
                    bio: card.bio,
                    persona,
                    avatar: previous?.avatar || "",
                    paragraphs: paragraphs(persona),
                    updated: Date.now(),
                  };
                  await saveRoleDraft(role);
                  setEditing({ role, creating: true });
                  setCompletion(undefined);
                }
              : undefined
          }
          notify={notify}
          onClose={() => setCompletion(undefined)}
        />
      )}
    </div>
  );
}
