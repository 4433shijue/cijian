import { db } from "./db";
import { confirmedSettings, guidedRules } from "./generator-guidance";
import { guidedInterviewSchema } from "./generator-types";
import { uid } from "./types";
import { assemble } from "./context";
import { prompt } from "./prompts";
import { generatorResultGroups } from "./generator-results";
import { completionDimensions } from "./role-completion-types";
import {
  generatorWire,
  interviewSchema,
  cardSchema,
  worldsSchema,
  type GeneratorSession,
  type GeneratorMaterial,
  type GeneratorTurn,
  type GeneratorStep,
} from "./generator-types";
import { frozenProfileSchema } from "./generator-types";
export async function connection() {
  const prefs = await db.preferences.get("preferences");
  const id =
    prefs?.generatorConnection === "dedicated"
      ? prefs.generatorProfileId
      : prefs?.activeProfile;
  const p = id ? await db.profiles.get(id) : undefined;
  if (!prefs || !p) throw Error("请在生成器的接口设置中配置可用连接");
  return { prefs, profile: frozenProfileSchema.parse(p) };
}

const MAX_RECORD = 10 * 1024 * 1024;
export function bounded<T>(value: T): T {
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_RECORD)
    throw Error(
      "这条生成资料超过 10 MiB，请减少素材或拆分会话；编辑内容仍保留。",
    );
  return value;
}
export function wire(kind: GeneratorStep["kind"]) {
  const schema =
    kind === "interview"
      ? interviewSchema
      : kind === "card"
        ? cardSchema
        : worldsSchema;
  return generatorWire(schema) as Record<string, unknown>;
}
const cardRules = `角色输出 targetId、name、bio、sections（以下十个维度恰好各一次：${completionDimensions.join("、")}）、preserved、changed、reasons。sections 每项有 title、content、basis、evidence、sourceIds。source/mixed 必须提供逐字连续的 evidence 和材料或问答 sourceIds；其余可为空。不得改目标 ID 或姓名。作者输入可引用 sourceIds=["input"]；其他引用使用 materials 或 history 里的 id。`;
export async function makeSteps(
  s: GeneratorSession,
  kind: "interview" | "compose",
  batchId: string = uid(),
  frozen?: Awaited<ReturnType<typeof connection>>,
) {
  const { prefs, profile } = frozen || (await connection());
  const materials = (await db.generatorMaterials.bulkGet(s.materialIds)).filter(
    (m): m is GeneratorMaterial => !!m,
  );
  if (materials.length !== s.materialIds.length)
    throw Error("参考快照缺失，请重新选择资料");
  const history = (await db.generatorTurns.bulkGet(s.turnIds)).filter(Boolean);
  const existing = (
    await db.generatorResults.where("sessionId").equals(s.id).toArray()
  ).filter((r) => r.revision === s.revision && !r.needsReview);
  const latest = [...generatorResultGroups(existing).values()].map((list) =>
    list.at(-1)!,
  );
  // Manual renaming changes the next request's display name, never its stable target ID.
  const input = {
    ...s.input,
    targets: s.input.targets.map((t) => ({
      ...t,
      autoName: latest.some((r) => r.kind === "card" && r.targetId === t.id)
        ? false
        : t.autoName,
      name:
        latest.find((r) => r.kind === "card" && r.targetId === t.id)?.card
          ?.name || t.name,
    })),
  };
  if (
    new Set(input.targets.map((t) => t.name.trim())).size !==
    input.targets.length
  )
    throw Error("手动编辑后的目标姓名重复，请用称呼区分人物后继续。");
  const plan: { kind: GeneratorStep["kind"]; targetId: string }[] =
    kind === "interview"
      ? [{ kind: "interview", targetId: "" }]
      : [
          ...s.input.targets.map((t) => ({
            kind: "card" as const,
            targetId: t.id,
          })),
          { kind: "world", targetId: "" },
        ];
  const output = [];
  for (const [ordinal, task] of plan.entries()) {
    const system =
      prompt(
        task.kind === "interview" ? "generatorInterview" : "generatorCompose",
        prefs,
      ) +
      (s.input.mode === "if" ? "\n" + prompt("generatorIf", prefs) : "") +
      (input.experience === "guided"
        ? "\n" + guidedRules
        : task.kind === "interview"
          ? "\n每轮提出 2～3 个相关问题，只剩一个关键问题时可只问一个。互斥选项单选，兼容的动机多选。"
          : "") +
      "\n" +
      (task.kind === "interview"
        ? "输出 message、confirmed、conflicts、unknown、questions、ready。问题和选项各有唯一 id；选项文本用 text，问题用 text 和 multiple。ready=true 时 questions 必须为空。"
        : task.kind === "card"
          ? cardRules +
            (input.experience === "guided"
              ? "\n只有目标 autoName=true 时允许用作者在访谈中确定的名字或拟定新名字替代暂称；其他姓名和所有 targetId 不变。"
              : "")
          : "只生成本次需要的新世界书，使用 worlds 数组，可为空。每项 title、text、type、audience、roleIds、knownBy。角色关联只可用目标名单 ID；公开范围不确定设 author，knownBy 为空。") +
      "\n返回符合以下结构的完整 JSON：" +
      JSON.stringify(
        task.kind === "interview" && input.experience === "guided"
          ? generatorWire(guidedInterviewSchema)
          : wire(task.kind),
      );
    const user = JSON.stringify({
      task: task.kind,
      input,
      targetId: task.targetId,
      materials: materials.map((m) => ({
        id: m.id,
        label: m.label,
        purpose: m.purpose,
        text: m.text,
      })),
      history,
      confirmedSettings: confirmedSettings(
        history.filter((t): t is GeneratorTurn => !!t),
      ),
      existingResults: latest.map((r) => ({
        id: r.id,
        card: r.card,
        world: r.world,
      })),
      instruction:
        task.kind === "interview"
          ? "继续访谈，或在足够时声明 ready。"
          : "作者要求现在成稿。缺少细节可以标为待补充；不要为填满捏造事实。",
    });
    assemble(
      system,
      "角色创作",
      [
        {
          id: "generator",
          label: "完整创作材料",
          text: user,
          mandatory: true,
          priority: 0,
        },
      ],
      profile.context,
      profile.maxOutput,
    );
    output.push(
      bounded({
        id: uid(),
        sessionId: s.id,
        revision: s.revision,
        batchId,
        ordinal,
        ...task,
        targets: input.targets,
        materialIds: s.materialIds,
        referenceResultIds: latest.map((r) => r.id),
        status: "pending" as const,
        created: Date.now(),
        raw: "",
        error: "",
        system,
        user,
        profile,
        promptTexts: Object.fromEntries(
          (
            ["generatorInterview", "generatorIf", "generatorCompose"] as const
          ).map((k) => [k, prompt(k, prefs)]),
        ),
      }),
    );
  }
  return output;
}
