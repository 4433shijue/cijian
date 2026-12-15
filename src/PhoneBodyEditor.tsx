import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { saveAsset } from "./phone-store";
import { emptyBody, type PhoneBody } from "./phone-types";

export function BodyEditor({
  value,
  onChange,
  storyId,
  moment = false,
  error,
  onSend,
}: {
  value: PhoneBody;
  onChange: (b: PhoneBody) => void;
  storyId: string;
  moment?: boolean;
  error: (s: string) => void;
  onSend?: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const latest = useRef(value);
  latest.current = value;
  const assets =
    useLiveQuery(
      () => db.phoneAssets.bulkGet(value.assets),
      [value.assets.join()],
    ) || [];
  return (
    <div className="phone-body-editor">
      {!moment && (
        <label>
          消息形式
          <select
            aria-label="消息形式"
            value={value.type}
            onChange={(e) =>
              onChange({
                ...emptyBody(),
                text: value.text,
                type: e.target.value as PhoneBody["type"],
              })
            }
          >
            <option value="text">文字</option>
            <option value="image">图片</option>
            <option value="sticker">表情</option>
            <option value="audio">语音</option>
            <option value="transfer">剧情转账</option>
            <option value="call">通话记录</option>
          </select>
        </label>
      )}
      <textarea
        aria-label={moment ? "动态内容" : "手机消息内容"}
        placeholder={
          value.type === "audio"
            ? "语音文字（AI 将参考这里的文字）"
            : value.type === "image" || value.type === "sticker"
              ? "图片说明（AI 将参考这里的文字）"
              : "写下内容…"
        }
        onKeyDown={(e) => {
          if (
            (e.ctrlKey || e.metaKey) &&
            e.key === "Enter" &&
            !uploading &&
            onSend
          ) {
            e.preventDefault();
            onSend();
          }
        }}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
      />
      {value.type === "image" && (
        <label className="field">
          照片画面说明
          <textarea
            aria-label="照片画面说明"
            value={value.imagePrompt || ""}
            onChange={(e) =>
              onChange({ ...value, imagePrompt: e.target.value })
            }
            placeholder="画面里具体有什么；禁止自拍和拍摄者本人入镜"
          />
        </label>
      )}
      {(moment || ["image", "sticker", "audio"].includes(value.type)) && (
        <label className="phone-upload">
          {uploading
            ? "正在保存素材…"
            : value.type === "audio"
              ? "添加本地音频 · 最大 10 MiB"
              : `添加图片 · ${moment ? "最多九张" : "一张"}`}
          <input
            aria-label={
              value.type === "audio" ? "上传手机音频" : "上传手机图片"
            }
            disabled={uploading}
            type="file"
            multiple={moment}
            accept={
              value.type === "audio"
                ? "audio/*"
                : "image/png,image/jpeg,image/webp,image/gif"
            }
            onChange={async (e) => {
              const files = [...(e.target.files || [])];
              e.target.value = "";
              if (files.length + value.assets.length > (moment ? 9 : 1)) {
                error("素材数量超出限制，请先移除已有素材");
                return;
              }
              setUploading(true);
              try {
                const ids = [];
                for (const file of files)
                  ids.push(await saveAsset(storyId, file));
                onChange({
                  ...latest.current,
                  assets: [...latest.current.assets, ...ids],
                });
              } catch (e) {
                error(String(e instanceof Error ? e.message : e));
              } finally {
                setUploading(false);
              }
            }}
          />
        </label>
      )}
      {!!assets.length && (
        <div className="phone-attachments">
          {assets.map(
            (a, i) =>
              a && (
                <div key={a.id}>
                  {a.mime.startsWith("image/") ? (
                    <img src={a.data} alt={a.name} />
                  ) : (
                    <audio src={a.data} controls />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...value,
                        assets: value.assets.filter((_, j) => i !== j),
                      })
                    }
                  >
                    移除 {a.name}
                  </button>
                </div>
              ),
          )}
        </div>
      )}
      {value.type === "transfer" && (
        <label>
          金额
          <input
            aria-label="剧情转账金额"
            value={value.amount}
            onChange={(e) => onChange({ ...value, amount: e.target.value })}
          />
        </label>
      )}
      {["audio", "call"].includes(value.type) && (
        <label>
          时长
          <input
            value={value.duration}
            placeholder="例如 00:23"
            onChange={(e) => onChange({ ...value, duration: e.target.value })}
          />
        </label>
      )}
      {value.type === "call" && (
        <label>
          通话状态
          <select
            value={value.callState}
            onChange={(e) =>
              onChange({
                ...value,
                callState: e.target.value as PhoneBody["callState"],
              })
            }
          >
            <option value="completed">已结束</option>
            <option value="missed">未接来电</option>
            <option value="declined">已拒绝</option>
          </select>
        </label>
      )}
    </div>
  );
}
