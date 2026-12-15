import { generatorPromptLabels } from "./generator-prompts";
import { version as appVersion } from "../package.json";
import { phonePromptLabels } from "./phone-prompts";
import { lazyPanel } from "./lazy-panel";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Trash2, Copy } from "lucide-react";
import { db } from "./db";
import { TheaterPresetSettings } from "./TheaterSettings";
import { inspirationCount } from "./inspiration";
import { memoryInterval, memoryReadLimit } from "./rounds";
import {
  uid,
  type Profile,
  type Preferences,
  type PromptKind,
  type StylePreset,
} from "./types";
import { ConnectionForm, protocols } from "./ConnectionForm";
import { defaults } from "./prompts";
import { builtInStylePresets } from "./style-presets";
import { Modal } from "./Modal";
import { type Notice, Field, Toggle } from "./LibraryUi";

const ImageStudioSettings = lazyPanel(() => import("./ImageStudioSettings"));
const ImageConnectionSettings = lazyPanel(() =>
  import("./ImageConnectionSettings").then((m) => ({
    default: m.ImageConnectionSettings,
  })),
);
const BackupSettings = lazyPanel(() =>
  import("./TransferPanels").then((m) => ({ default: m.BackupSettings })),
);
function ProfileEditor({
  value,
  onClose,
  notify,
}: {
  value: Profile;
  onClose: () => void;
  notify: Notice;
}) {
  return (
    <Modal title="模型接口" onClose={onClose}>
      <ConnectionForm
        value={value}
        onSaved={() => {
          notify("接口已保存并选用");
          onClose();
        }}
      />
    </Modal>
  );
}
function StylePresetSettings({
  prefs,
  notify,
}: {
  prefs: Preferences;
  notify: Notice;
}) {
  const [editing, setEditing] = useState<StylePreset>();
  const custom = prefs.stylePresets || [];
  const begin = (preset: StylePreset) => setEditing(structuredClone(preset));
  const save = async () => {
    if (!editing?.name.trim() || !editing.prompt.trim()) return;
    const next = [
      ...custom.filter((preset) => preset.id !== editing.id),
      {
        ...editing,
        name: editing.name.trim(),
        prompt: editing.prompt.trim(),
        builtIn: false,
      },
    ];
    await db.preferences.update("preferences", { stylePresets: next });
    setEditing(undefined);
    notify("文风预设已保存");
  };
  return (
    <section className="settings-card">
      <div className="section-title">
        <div>
          <h2>文风预设</h2>
          <p className="hint">正文和手机聊天共用。固定剧情边界仍由程序维护。</p>
        </div>
        <button
          onClick={() =>
            begin({
              id: uid(),
              name: "我的文风",
              description: "自己定义的写作习惯",
              prompt: "",
              scope: "both",
              builtIn: false,
            })
          }
        >
          <Plus size={16} />
          新建预设
        </button>
      </div>
      <div className="style-preset-grid">
        {builtInStylePresets.map((preset) => (
          <article className="style-preset-card" key={preset.id}>
            <span className="tag">内置</span>
            <strong>{preset.name}</strong>
            <p>{preset.description}</p>
            <button
              onClick={() =>
                begin({
                  ...preset,
                  id: uid(),
                  name: preset.name + "（自定义）",
                  builtIn: false,
                })
              }
            >
              <Copy size={15} />
              复制后修改
            </button>
          </article>
        ))}
        {custom.map((preset) => (
          <article className="style-preset-card custom" key={preset.id}>
            <span className="tag">自定义</span>
            <strong>{preset.name}</strong>
            <p>{preset.description || "还没有写说明"}</p>
            <div className="row">
              <button onClick={() => begin(preset)}>编辑</button>
              <button
                onClick={async () => {
                  await db.preferences.update("preferences", {
                    stylePresets: custom.filter(
                      (item) => item.id !== preset.id,
                    ),
                  });
                  notify("文风预设已删除");
                }}
              >
                删除
              </button>
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <div className="inline-editor style-preset-editor">
          <h3>{editing.builtIn ? "复制文风预设" : "编辑文风预设"}</h3>
          <Field label="名称">
            <input
              required
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </Field>
          <Field label="说明">
            <input
              value={editing.description}
              onChange={(e) =>
                setEditing({ ...editing, description: e.target.value })
              }
            />
          </Field>
          <Field label="适用范围">
            <select
              value={editing.scope}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  scope: e.target.value as StylePreset["scope"],
                })
              }
            >
              <option value="both">正文与手机作品</option>
              <option value="novel">仅正文</option>
              <option value="chat">仅手机作品</option>
            </select>
          </Field>
          <Field label="风格要求">
            <textarea
              className="long-text"
              required
              value={editing.prompt}
              onChange={(e) =>
                setEditing({ ...editing, prompt: e.target.value })
              }
              placeholder="例如：多用短句，减少情绪解释，让动作承担情绪。"
            />
          </Field>
          <div className="row">
            <button
              className="primary"
              disabled={!editing.name.trim() || !editing.prompt.trim()}
              onClick={() => void save()}
            >
              保存预设
            </button>
            <button onClick={() => setEditing(undefined)}>取消</button>
          </div>
        </div>
      )}
    </section>
  );
}
export function SettingsPage({ notify }: { notify: Notice }) {
  const profiles = useLiveQuery(() => db.profiles.toArray(), []) || [],
    prefs = useLiveQuery(() => db.preferences.get("preferences"), []);
  const [edit, setEdit] = useState<Profile>(),
    [kind, setKind] = useState<PromptKind>("novel"),
    [inspirationWindow, setInspirationWindow] = useState("3"),
    [memoryEvery, setMemoryEvery] = useState("5"),
    [memoryLimit, setMemoryLimit] = useState("8"),
    [custom, setCustom] = useState("");
  useEffect(() => {
    setCustom(prefs?.prompts[kind]?.text ?? defaults[kind]);
  }, [kind, prefs?.prompts[kind]?.text]);
  useEffect(() => {
    setInspirationWindow(
      String(inspirationCount(prefs?.inspirationParagraphs)),
    );
  }, [prefs?.inspirationParagraphs]);
  useEffect(() => {
    if (prefs) {
      setMemoryEvery(String(memoryInterval(prefs)));
      setMemoryLimit(String(memoryReadLimit(prefs)));
    }
  }, [prefs?.memoryIntervalRounds, prefs?.memoryAutoReadLimit]);
  if (!prefs) return null;
  return (
    <div className="page settings-page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">MAKE YOURSELF AT HOME</span>
          <h1>让此间合你心意</h1>
          <p>接好灵感的来路，也为故事留一份备份。此间 {appVersion}</p>
        </div>
      </header>
      <nav className="index-nav" aria-label="设置目录">
        {["模型与连接", "绘画", "数据", "创作与开发"].map((x, i) => (
          <button
            key={x}
            onClick={() =>
              document
                .getElementById("pref-" + i)
                ?.scrollIntoView({ block: "start" })
            }
          >
            {x}
          </button>
        ))}
      </nav>
      <section id="pref-0" className="settings-card">
        <div className="section-title">
          <div>
            <h2>模型与连接</h2>
            <p className="hint">使用你自己的接口、密钥和模型。</p>
          </div>
          <button
            onClick={() =>
              setEdit({
                id: uid(),
                name: "我的接口",
                protocol: "chat",
                url: "",
                model: "",
                stream: true,
                context: 32000,
                maxOutput: 4096,
                timeout: 120,
                remember: false,
              })
            }
          >
            <Plus size={16} />
            添加接口
          </button>
        </div>
        {profiles.map((p) => (
          <div className="profile-row" key={p.id}>
            <input
              aria-label={"选用" + p.name}
              type="radio"
              checked={prefs.activeProfile === p.id}
              onChange={async () => {
                await db.preferences.update("preferences", {
                  activeProfile: p.id,
                });
              }}
            />
            <div>
              <strong>{p.name}</strong>
              <p>
                {protocols[p.protocol]} · {p.model}
              </p>
            </div>
            <button onClick={() => setEdit(p)}>配置</button>
            <button
              aria-label={"删除接口" + p.name}
              onClick={async () => {
                if (confirm("删除这个接口配置？"))
                  await db.profiles.delete(p.id);
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {!profiles.length && (
          <p className="hint">还没有接口。添加一个，就可以开始扩写和聊天。</p>
        )}
      </section>
      <div id="pref-1" />
      <ImageConnectionSettings />
      <div id="pref-2" />
      <BackupSettings notify={notify} />
      <section id="pref-3" className="settings-card">
        <h2>开发者模式</h2>
        <Toggle
          label="显示内部提示词编辑器"
          value={prefs.developer}
          onChange={async (v) => {
            await db.preferences.update("preferences", { developer: v });
          }}
        />
        <p className="hint">
          关闭只隐藏编辑入口，已启用的自定义提示词继续生效。剧情边界、输出格式与知情过滤由程序固定维护。
        </p>
        {prefs.developer && (
          <>
            <Toggle
              label="台词检查（只提醒，不拦截）"
              value={!!prefs.dialogueCheck}
              onChange={(value) =>
                db.preferences
                  .update("preferences", { dialogueCheck: value })
                  .then(() => {})
              }
            />
            <p className="hint">
              默认关闭。开启后只提示台词用字差异，完整正文仍会直接保存；标点变化也可能触发提醒。
            </p>
            <p className="hint">
              正文最多读取20回原文；角色手机另有20轮可知记录，按16～20回分批滚动。删除和被替换的旧版本不参与请求。
            </p>
            <Field label="每几回合自动提炼记忆">
              <input
                type="number"
                min={1}
                step={1}
                value={memoryEvery}
                onChange={(e) => {
                  setMemoryEvery(e.target.value);
                  const n = Number(e.target.value);
                  if (Number.isSafeInteger(n) && n >= 1)
                    void db.preferences
                      .update("preferences", { memoryIntervalRounds: n })
                      .catch(() => notify("记忆频率保存失败"));
                }}
                onBlur={() => setMemoryEvery(String(memoryInterval(prefs)))}
              />
            </Field>
            <Field label="最多自动读取几条回合记忆">
              <input
                type="number"
                min={0}
                step={1}
                value={memoryLimit}
                onChange={(e) => {
                  setMemoryLimit(e.target.value);
                  const n = Number(e.target.value);
                  if (e.target.value && Number.isSafeInteger(n) && n >= 0)
                    void db.preferences
                      .update("preferences", { memoryAutoReadLimit: n })
                      .catch(() => notify("记忆数量保存失败"));
                }}
                onBlur={() => setMemoryLimit(String(memoryReadLimit(prefs)))}
              />
            </Field>
            <p className="hint">
              默认每5回整理一段、自动读取8条；读取数量设为0可关闭自动选择。记忆库可临时增减下一次参考。自动提炼会调用当前接口，失败时保留进度并提示。
            </p>
            <Field label="灵感小助手参考正文段数">
              <input
                type="number"
                min={1}
                max={20}
                step={1}
                value={inspirationWindow}
                onChange={(event) => {
                  const value = event.target.value;
                  setInspirationWindow(value);
                  const count = Number(value);
                  if (Number.isInteger(count) && count >= 1 && count <= 20)
                    void db.preferences
                      .update("preferences", { inspirationParagraphs: count })
                      .catch(() => notify("参考段数没能保存，请重试。"));
                }}
                onBlur={() =>
                  setInspirationWindow(
                    String(inspirationCount(prefs.inspirationParagraphs)),
                  )
                }
              />
            </Field>
            <p className="hint">
              默认参考最近 3 段完整正文，可设为 1 到 20
              段，另参考有效正文来源的已确认记忆，不读取手机作品，并区分人物知情范围。新一轮灵感会使用新段数，关闭开发者模式后设置仍生效。
            </p>
            <Field label="编辑提示词">
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as PromptKind)}
              >
                <option value="novel">小说扩写</option>
                <option value="chat">手机聊天</option>
                {Object.entries({
                  ...phonePromptLabels,
                  ...generatorPromptLabels,
                }).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
                <option value="facts">事实摘录</option>
                <option value="memory">记忆整理</option>
                <option value="inspiration">灵感小助手</option>
                <option value="theater">小剧场</option>
              </select>
            </Field>
            <textarea
              className="long-text"
              aria-label="自定义内部提示词"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <div className="row">
              <button
                className="primary"
                onClick={async () => {
                  await db.preferences.update("preferences", {
                    prompts: {
                      ...prefs.prompts,
                      [kind]: { text: custom, enabled: true },
                    },
                  });
                  notify("自定义提示词已保存并启用");
                }}
              >
                保存并启用
              </button>
              <Toggle
                label="使用自定义版本"
                value={!!prefs.prompts[kind]?.enabled}
                onChange={async (enabled) => {
                  await db.preferences.update("preferences", {
                    prompts: {
                      ...prefs.prompts,
                      [kind]: {
                        text: prefs.prompts[kind]?.text ?? custom,
                        enabled,
                      },
                    },
                  });
                }}
              />
              <button
                onClick={async () => {
                  await db.preferences.update("preferences", {
                    prompts: {
                      ...prefs.prompts,
                      [kind]: { text: defaults[kind], enabled: false },
                    },
                  });
                  setCustom(defaults[kind]);
                }}
              >
                恢复默认
              </button>
            </div>
            <p className="hint">
              最终请求可以在故事中的“本次参考内容”查看。此处调整写作习惯，不能绕过角色知情范围。
            </p>
          </>
        )}
      </section>
      {prefs.developer && <ImageStudioSettings />}
      {prefs.developer && <StylePresetSettings prefs={prefs} notify={notify} />}
      {prefs.developer && (
        <TheaterPresetSettings prefs={prefs} notify={notify} />
      )}
      {edit && (
        <ProfileEditor
          value={edit}
          notify={notify}
          onClose={() => setEdit(undefined)}
        />
      )}
    </div>
  );
}
