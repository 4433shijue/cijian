import {proposalWire} from "./relations";
import { generatorOutputSchemas } from "./generator-types";
import { phoneOutputSchemas } from "./phone-prompts";
import type { PromptKind } from "./types";
import { htmlOutputSchema } from "./theater-html";

const unwrap = (raw: string) =>
  raw
    .trim()
    .replace(/^```(?:json)?\s*\n?([\s\S]*?)\s*```$/i, "$1")
    .trim();

// Accept wrappers around one complete JSON value, but never repair missing data.
export function parseJSON(raw: string): any {
  const text = unwrap(raw);
  try {
    return JSON.parse(text);
  } catch {
    /* Inspect complete containers below. */
  }
  const values: unknown[] = [];
  let start = -1,
    depth = 0,
    quoted = false,
    escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (start < 0) {
      if (c === "{" || c === "[") {
        start = i;
        depth = 1;
      }
      continue;
    }
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      if (--depth === 0) {
        try {
          values.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          /* Invalid container. */
        }
        start = -1;
      }
    }
  }
  if (values.length === 1 && start < 0) return values[0];
  throw Error(
    values.length > 1
      ? "模型返回了多份 JSON，无法确定要采用哪一份。"
      : "模型返回的 JSON 格式不完整或无法解析。",
  );
}

/** Read one top-level JSON string, including a safely decoded streaming prefix.
 * Never mistake a nested property or HTML's quoted text for a response field. */
export function topLevelString(
  raw: string,
  key: string,
): { value: string; complete: boolean } | undefined {
  const source = unwrap(raw);
  const start = source.indexOf("{");
  if (start < 0) return;
  const read = (at: number) => {
    let value = "";
    for (let i = at + 1; i < source.length; i++) {
      const c = source[i];
      if (c === '"') return { value, complete: true, end: i };
      if (c !== "\\") {
        if (c.charCodeAt(0) < 32) return;
        value += c;
        continue;
      }
      const next = source[++i];
      if (next === undefined) return { value, complete: false, end: i };
      if (next === "u") {
        const hex = source.slice(i + 1, i + 5);
        if (hex.length < 4)
          return { value, complete: false, end: source.length };
        if (!/^[\da-f]{4}$/i.test(hex)) return;
        value += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else {
        const escapes: Record<string, string> = {
          '"': '"',
          "\\": "\\",
          "/": "/",
          b: "\b",
          f: "\f",
          n: "\n",
          r: "\r",
          t: "\t",
        };
        if (!(next in escapes)) return;
        value += escapes[next];
      }
    }
    return { value, complete: false, end: source.length };
  };
  let depth = 0;
  let previous = "";
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (/\s/.test(c)) continue;
    if (c === '"') {
      const token = read(i);
      if (!token?.complete) return;
      if (depth === 1 && (previous === "{" || previous === ",")) {
        let at = token.end + 1;
        while (/\s/.test(source[at] || "x")) at++;
        if (source[at] !== ":") return;
        at++;
        while (/\s/.test(source[at] || "x")) at++;
        if (token.value === key) {
          if (source[at] !== '"') return;
          const found = read(at);
          return found && { value: found.value, complete: found.complete };
        }
      }
      i = token.end;
    } else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      if (--depth === 0) return;
    }
    previous = c;
  }
}

export function draftText(raw: string): string {
  try {
    const data = parseJSON(raw);
    if (typeof data?.text === "string") return data.text;
    if (Array.isArray(data?.messages))
      return data.messages
        .filter((x: unknown) => typeof x === "string")
        .join("\n");
    return typeof data === "string" ? data : "";
  } catch {
    const text = unwrap(raw);
    const field = topLevelString(raw, "text");
    if (field) return field.value;
    // Plain prose is recoverable; protocol objects and broken JSON stay in raw details.
    return /^[\[{]/.test(text) ||
      /"(?:text|messages|error|theaterHtml|theater)"\s*:/.test(text)
      ? ""
      : text;
  }
}

export function quotedDialogue(input: string) {
  const matches = [
    ...input.matchAll(
      /“([^”]+)”|「([^」]+)」|『([^』]+)』|"((?:[^"\\]|\\.)+)"/g,
    ),
  ];
  return matches.flatMap((m) => {
    const before = input.slice(Math.max(0, m.index! - 14), m.index);
    const after = input.slice(m.index! + m[0].length);
    const spoken =
      /(?:说|问|答|喊|道|回复|台词|开口)[^。！？\n]{0,8}$/.test(before) ||
      /^[，,]?\s*[^。！？\n]{0,8}(?:说|问|答|喊|道)/.test(after);
    if (
      !spoken &&
      /^(?:的(?:表情|眼神|感觉|样子|意思|语气)|这个(?:词|字|称呼)|一词|二字)/.test(
        after,
      )
    )
      return [];
    return [(m[1] || m[2] || m[3] || m[4]).replace(/\\"/g, '"')];
  });
}
const dialogueForm = (text: string) =>
  text
    .normalize("NFC")
    .replace(/\s+/g, "")
    .replace(/(?:…+|\.{3,}|⋯+)/g, "…")
    .replace(/[“”「」『』]/g, '"');
export function missingQuotes(input: string, text: string) {
  const body = dialogueForm(text);
  return quotedDialogue(input).filter((q) => !body.includes(dialogueForm(q)));
}
export function checkQuotes(input: string, text: string) {
  const missing = missingQuotes(input, text);
  if (missing.length)
    throw Error(
      "以下台词可能被改动或遗漏，已保留草稿，请检查后重写或确认采用。\n" +
        missing.map((q) => `「${q}」`).join("\n"),
    );
}

const string = { type: "string" };
const array = (items: unknown) => ({ type: "array", items });
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const fact = object({ quote: string, knownBy: array(string) });
export const novelTheaterSchema = object({
  text: string,
  facts: array(fact),
  theater: htmlOutputSchema,
});
export const outputSchemas: Record<PromptKind, ReturnType<typeof object>> = {
  ...generatorOutputSchemas,
  ...phoneOutputSchemas,
  novel: object({ text: string, facts: array(fact) }),
  theater: object({ theater: htmlOutputSchema }),
  chat: object({ messages: array(string) }),
  facts: object({ facts: array(fact) }),
  memory: object({ text: string, changes:proposalWire }),
  inspiration: object({
    options: array(
      object({
        title: string,
        text: string,
      }),
    ),
  }),
};
