import { useEffect, useState } from "react";
import { db, keyFor } from "./db";
import { type Profile } from "./types";
import { saveGeneratorConnection } from "./generator";

export const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
export function RecoveryEditor({
  raw,
  disabled,
  onRecover,
}: {
  raw: string;
  disabled: boolean;
  onRecover: (raw: string) => void;
}) {
  const [text, setText] = useState(raw);
  useEffect(() => setText(raw), [raw]);
  return (
    <details>
      <summary>编辑输出并在本地重新解析</summary>
      <textarea
        aria-label="待恢复的原始输出"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button disabled={disabled} onClick={() => onRecover(text)}>
        重新解析，不调用 API
      </button>
    </details>
  );
}
export function GeneratorConnection({
  disabled,
  onError,
}: {
  disabled: boolean;
  onError: (text: string) => void;
}) {
  const [mode, setMode] = useState<"inherit" | "dedicated">("inherit");
  const [profile, setProfile] = useState<Profile>({
    id: "",
    name: "角色生成器专用接口",
    protocol: "chat",
    url: "",
    model: "",
    stream: true,
    context: 64000,
    maxOutput: 8192,
    timeout: 120,
    temperature: 0.8,
    remember: false,
  });
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void (async () => {
      const p = await db.preferences.get("preferences");
      const dedicated = p?.generatorProfileId
        ? await db.profiles.get(p.generatorProfileId)
        : undefined;
      if (!active) return;
      setMode(p?.generatorConnection || "inherit");
      if (dedicated) {
        setProfile(dedicated);
        setKey(keyFor(dedicated));
      }
    })()
      .catch((e) => {
        if (active) onError(err(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <fieldset disabled={disabled || loading} className="generator-connection">
      <legend>生成器接口设置</legend>
      {loading && <p role="status">正在读取接口配置…</p>}
      <label>
        连接方式
        <select
          aria-label="连接方式"
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
        >
          <option value="inherit">跟随通用接口</option>
          <option value="dedicated">使用专用接口</option>
        </select>
      </label>
      {mode === "dedicated" && (
        <>
          <label>
            协议
            <select
              aria-label="协议"
              value={profile.protocol}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  protocol: e.target.value as Profile["protocol"],
                })
              }
            >
              {["chat", "responses", "claude", "gemini"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          {(
            [
              ["url", "接口地址"],
              ["model", "模型"],
            ] as const
          ).map(([field, label]) => (
            <label key={field}>
              {label}
              <input
                value={profile[field]}
                onChange={(e) =>
                  setProfile({ ...profile, [field]: e.target.value })
                }
              />
            </label>
          ))}
          <label>
            API Key
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          {(
            [
              ["temperature", "温度"],
              ["context", "上下文容量"],
              ["maxOutput", "输出上限"],
              ["timeout", "超时秒数"],
            ] as const
          ).map(([field, label]) => (
            <label key={field}>
              {label}
              <input
                type="number"
                min={field === "temperature" ? 0 : 1}
                max={field === "temperature" ? 2 : undefined}
                step={field === "temperature" ? 0.1 : 1}
                value={profile[field] ?? ""}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    [field]:
                      e.target.value === "" && field === "temperature"
                        ? undefined
                        : Number(e.target.value),
                  })
                }
              />
            </label>
          ))}
          <label className="generator-check">
            <input
              type="checkbox"
              checked={profile.stream}
              onChange={(e) =>
                setProfile({ ...profile, stream: e.target.checked })
              }
            />
            流式接收
          </label>
          <label className="generator-check">
            <input
              type="checkbox"
              checked={profile.remember}
              onChange={(e) =>
                setProfile({ ...profile, remember: e.target.checked })
              }
            />
            仅在此浏览器记住密钥
          </label>
        </>
      )}
      <button
        onClick={() => {
          void saveGeneratorConnection(mode, profile, key)
            .then(() => setSaved("生成器连接已保存"))
            .catch((e) => onError(err(e)));
        }}
      >
        保存生成器连接
      </button>
      <span role="status">{saved}</span>
    </fieldset>
  );
}
