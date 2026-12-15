import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Smartphone, BookOpen } from "lucide-react";
import { db } from "./db";
import type { Story } from "./types";
import type { ImageJob } from "./image-types";

export function savePrefs(id: string, delta: Record<string, string>) {
  return db.transaction("rw", db.stories, async () => {
    const s = await db.stories.get(id);
    if (!s) throw Error("作品已删除");
    await db.stories.update(id, {
      preferencesV4: { ...s.preferencesV4, ...delta },
    });
  });
}

export function Craft({
  story: s,
  kind,
}: {
  story: Story;
  kind: "reading" | "voice" | "prose" | "scene";
}) {
  const prefs = s.preferencesV4 || {};
  const phone = kind === "voice";
  const choices =
    kind === "reading"
      ? { 阅读主题: ["湖畔水彩", "暖纸", "纯净", "夜间"] }
      : phone
        ? {
            消息长短: ["顺其自然", "惜字如金", "耐心详谈"],
            分条: ["按意思停顿", "整段发出", "碎片短句"],
            表达: ["依照关系", "主动分享", "含蓄试探", "回避敏感话题"],
          }
        : kind === "scene"
          ? { 构图: ["自动", "特写", "半身", "全身", "环境远景", "双人互动"] }
          : {
              叙事视角: ["沿用前文", "第三人称限知", "第一人称", "客观镜头"],
              人物距离: ["随情境", "贴近人物", "旁观留白"],
              节奏: ["自然", "缓慢", "紧凑"],
              描写密度: ["适中", "极简", "丰富"],
              感官偏好: ["随人物注意力", "听觉", "视觉", "触觉", "气味"],
              潜台词: ["自然", "克制含蓄", "直接明快"],
            };
  const fields = phone
    ? ["称呼与标点"]
    : kind === "scene"
      ? [
          "场景依据",
          "服装与配饰",
          "地点与天气",
          "时间与光线",
          "人物站位与身高差",
        ]
      : [];
  const [error, setError] = useState("");
  function save(delta: Record<string, string>) {
    setError("");
    void savePrefs(s.id, delta).catch(() => setError("偏好保存失败，请重试"));
  }
  const content = (
    <>
      <div className="folio-grid">
        {Object.entries(choices).map(([k, values]) => (
          <label className="field" key={k}>
            {k}
            <select
              aria-label={k}
              value={prefs[k] || values[0]}
              onChange={(e) => save({ [k]: e.target.value })}
            >
              {values.map((v: string) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
        {fields.map((k) => (
          <label className="field" key={k}>
            {k}
            <textarea
              key={prefs[k]}
              maxLength={1200}
              defaultValue={prefs[k]}
              onBlur={(e) => save({ [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
  if (kind === "reading") return content;
  return (
    <details className="folio">
      <summary>
        {phone ? "聊天口吻" : kind === "scene" ? "封面与连续插画" : "叙事偏好"}
      </summary>
      {content}
      {kind === "scene" && (
        <div className="row">
          <button
            onClick={() => {
              if (confirm("清空本场造型与环境记录？已生成插画不变。"))
                save(Object.fromEntries(fields.map((k) => [k, ""])));
            }}
          >
            新场景
          </button>
          {s.cover && (
            <button
              onClick={() => db.stories.update(s.id, { cover: undefined })}
            >
              恢复默认封面
            </button>
          )}
        </div>
      )}
    </details>
  );
}
export function PictureChoice({ job }: { job: ImageJob }) {
  const [note, setNote] = useState("");
  async function adopt(cover: boolean) {
    try {
      await db.transaction(
        "rw",
        db.imageJobs,
        db.stories,
        db.imageAssets,
        db.events,
        async () => {
          const current = await db.imageJobs.get(job.id),
            src = await db.events.get(job.sourceId),
            s = await db.stories.get(job.storyId),
            asset = await db.imageAssets.get(job.assetId);
          if (
            !s ||
            !src ||
            src.deleted ||
            src.versionId !== job.sourceVersionId ||
            current?.assetId !== job.assetId ||
            asset?.storyId !== s.id ||
            src.storyId !== s.id
          )
            throw Error("原图或正文已变化，请重新选择");
          if (cover) await db.stories.update(s.id, { cover: job.assetId });
          else
            await db.stories.update(s.id, {
              preferencesV4: {
                ...s.preferencesV4,
                场景依据: (job.plan?.description || "").slice(0, 1200),
              },
            });
        },
      );
      setNote(cover ? "已设为作品封面" : "已采用本场景");
    } catch (e) {
      setNote(String(e));
    }
  }
  return (
    <>
      <button onClick={() => adopt(true)}>设为作品封面</button>
      <button disabled={!job.plan?.description} onClick={() => adopt(false)}>
        沿用此场景
      </button>
      <span role="status">{note}</span>
    </>
  );
}

export function Cover({ story: s }: { story: Story }) {
  const picture = useLiveQuery(
    () => (s.cover ? db.imageAssets.get(s.cover) : undefined),
    [s.cover],
  );
  const seed = Array.from(s.id).reduce(
    (v, c) => (31 * v + c.charCodeAt(0)) >>> 0,
    0,
  );
  return (
    <div className={"cover cover-" + (seed % 6)}>
      {picture?.storyId === s.id && (
        <img src={picture.data} alt="" loading="lazy" />
      )}
      <span>{s.kind === "phone" ? "手机作品" : "小说作品"}</span>
      {s.kind === "phone" ? <Smartphone size={27} /> : <BookOpen size={27} />}
      <h3>{s.title}</h3>
    </div>
  );
}
export function LastLine({ story: s }: { story: Story }) {
  const text = useLiveQuery(async () => {
    if (s.kind === "phone") {
      const result = await db.phoneRecords
        .where("[storyId+seq]")
        .between([s.id, 0], [s.id, Infinity])
        .reverse()
        .filter(
          (x) =>
            !x.deleted &&
            !x.retracted &&
            !x.legacyDraft &&
            x.audience.includes(s.player),
        )
        .first();
      return result?.body.text;
    }
    const result = await db.events
      .where("[storyId+seq]")
      .between([s.id, 0], [s.id, Infinity])
      .reverse()
      .filter(
        (e) => e.kind === "novel" && !e.deleted && e.status === "complete",
      )
      .first();
    return result?.text.slice(-100);
  }, [s.id, s.kind, s.player]);
  return (
    <p>
      {text ||
        s.background ||
        (s.kind === "phone"
          ? "还没有收到消息。"
          : "还没有写下开场，故事正等着你。")}
    </p>
  );
}
