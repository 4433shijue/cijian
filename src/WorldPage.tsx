import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Leaf, Plus, Trash2 } from "lucide-react";
import { db } from "./db";
import { uid, type WorldEntry } from "./types";
import { Modal } from "./Modal";
import { type Notice, Field, Toggle, PickRoles, Empty } from "./LibraryUi";

export function WorldPage({ notify }: { notify: Notice }) {
  const entries = useLiveQuery(() => db.world.toArray(), []) || [],
    roles = useLiveQuery(() => db.roles.toArray(), []) || [],
    stories = useLiveQuery(() => db.stories.toArray(), []) || [];
  const [edit, setEdit] = useState<WorldEntry>();
  const names = {
    world: "世界观",
    relationship: "关系与往事",
    rule: "语言与行为",
    fact: "当前故事事实",
  };
  return (
    <div className="page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">THINGS WORTH REMEMBERING</span>
          <h1>世界的一角</h1>
          <p>让约定有迹可循，让秘密只被该知道的人知道。</p>
        </div>
        <button
          className="primary"
          onClick={() =>
            setEdit({
              id: uid(),
              title: "",
              text: "",
              type: "world",
              enabled: true,
              always: true,
              keywords: [],
              roleIds: [],
              storyIds: [],
              knownBy: [],
              audience: "all",
            })
          }
        >
          <Plus size={18} />
          写一条设定
        </button>
      </header>
      <div className="world-list">
        {entries.map((w) => (
          <article className="world-card" key={w.id}>
            <div className="world-icon">
              <Leaf />
            </div>
            <div>
              <span className="tag">
                {names[w.type]} ·{" "}
                {w.audience === "all"
                  ? "所有角色可知"
                  : w.audience === "author"
                    ? "仅作者可见"
                    : "指定角色可知"}
              </span>
              <h2>{w.title}</h2>
              <p>{w.text}</p>
              <span className="hint">
                {w.always
                  ? "每次带入"
                  : `关键词触发 · ${w.keywords.join("、")}`}
              </span>
            </div>
            <div className="vertical-actions">
              <Toggle
                label="启用"
                value={w.enabled}
                onChange={async (v) => {
                  await db.world.update(w.id, { enabled: v });
                }}
              />
              <button onClick={() => setEdit(w)}>编辑</button>
              <button
                aria-label={"删除" + w.title}
                onClick={async () => {
                  if (confirm("删除这条世界书设定？"))
                    await db.world.delete(w.id);
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {!entries.length && (
        <Empty>一座城、一件往事，或者一句不能忘记的话。</Empty>
      )}
      {edit && (
        <Modal title="世界书设定" onClose={() => setEdit(undefined)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await db.world.put(edit);
              setEdit(undefined);
              notify("设定已保存，绑定它的故事会使用新版本");
            }}
          >
            <Field label="标题">
              <input
                required
                value={edit.title}
                onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              />
            </Field>
            <Field label="类型">
              <select
                value={edit.type}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    type: e.target.value as WorldEntry["type"],
                  })
                }
              >
                {Object.entries(names).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="设定正文">
              <textarea
                required
                className="long-text"
                value={edit.text}
                onChange={(e) => setEdit({ ...edit, text: e.target.value })}
              />
            </Field>
            <Field label="谁可以知道">
              <select
                value={edit.audience}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    audience: e.target.value as WorldEntry["audience"],
                  })
                }
              >
                <option value="all">所有参与角色</option>
                <option value="roles">指定角色</option>
                <option value="author">仅作者</option>
              </select>
            </Field>
            {edit.audience === "roles" && (
              <PickRoles
                roles={roles}
                selected={edit.knownBy}
                onChange={(knownBy) => setEdit({ ...edit, knownBy })}
              />
            )}
            <details>
              <summary>作用范围（留空表示不限）</summary>
              <Field label="涉及的角色">
                <PickRoles
                  roles={roles}
                  selected={edit.roleIds}
                  onChange={(roleIds) => setEdit({ ...edit, roleIds })}
                />
              </Field>
              <Toggle
                label="所有指定角色同时参与时才生效"
                value={edit.match === "all"}
                onChange={(v) => setEdit({ ...edit, match: v ? "all" : "any" })}
              />
              <Field label="仅限故事">
                {stories.map((s) => (
                  <Toggle
                    key={s.id}
                    label={s.title}
                    value={edit.storyIds.includes(s.id)}
                    onChange={(v) =>
                      setEdit({
                        ...edit,
                        storyIds: v
                          ? [...edit.storyIds, s.id]
                          : edit.storyIds.filter((id) => id !== s.id),
                      })
                    }
                  />
                ))}
              </Field>
            </details>
            <Toggle
              label="常驻 · 每次必读"
              value={edit.always}
              onChange={(always) => setEdit({ ...edit, always })}
            />
            {!edit.always && (
              <Field label="触发关键词 · 逗号分隔">
                <input
                  value={edit.keywords.join(",")}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      keywords: e.target.value
                        .split(/[,，]/)
                        .map((s) => s.trim()),
                    })
                  }
                />
              </Field>
            )}
            <button className="primary">保存设定</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
