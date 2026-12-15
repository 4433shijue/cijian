export type Protocol = "chat" | "responses" | "claude" | "gemini";
export type PromptKind =
  "novel" | "chat" | "facts" | "memory" | "inspiration" | "theater" | "phoneDecision" | "phoneMoment" | "phoneInteraction" | "phoneDocument" | "phoneEvent" | "phoneVariant" | "phoneHabits" | "generatorInterview" | "generatorIf" | "generatorCompose";
export type TheaterPresentation =
  | "dialogue"
  | "detail-list"
  | "subtext-card"
  | "forum"
  | "body-status"
  | "evidence-board"
  | "relationship-card"
  | "scene-board"
  | "custom";
export interface TheaterPreset {
  id: string;
  name: string;
  prompt: string;
  presentation?: TheaterPresentation;
  experience?: string;
}
export type TheaterDensity = "light" | "standard" | "rich";
export type TheaterStatus = "running" | "complete" | "failed" | "interrupted";
export interface TheaterItem {
  id: string;
  author: string;
  badge: string;
  title: string;
  text: string;
  quote: string;
  certainty: "observed" | "inferred" | "unknown" | "fiction";
  replyTo: string;
  group: string;
  status: "unmentioned" | "stable" | "subtle" | "clear" | "impact" | "";
  fields: { label: string; value: string }[];
  origin?: "user" | "ai";
}
export interface TheaterSection {
  id: string;
  title: string;
  presentation: TheaterPresentation;
  theme: "paper" | "forest" | "night";
  items: TheaterItem[];
  html?: string;
}
export interface TheaterData {
  version: 1;
  sections: TheaterSection[];
}
export type TheaterState = null | boolean | number | string | TheaterState[] | { [key: string]: TheaterState };
export interface TheaterHtmlPage { id: string; title: string; html: string }
export interface TheaterHtmlDocument { version: 2; sections: TheaterHtmlPage[] }
export interface TheaterInteraction {
  id: string;
  sectionId: string;
  itemId?: string;
  userItemId?: string;
  kind: "reply" | "expand";
  input: string;
  status: TheaterStatus;
  raw: string;
  error: string;
  created: number;
  updated: number;
}
export interface TheaterRecord {
  id: string;
  storyId: string;
  eventId: string;
  sourceVersionId: string;
  presets: TheaterPreset[];
  density?: TheaterDensity;
  html: string;
  text: string;
  raw: string;
  status: TheaterStatus;
  error: string;
  created: number;
  updated: number;
  previousId?: string;
  data?: TheaterData;
  likes?: string[];
  bookmarks?: string[];
  reading?: { clarity: boolean; fontSize: number };
  replyDrafts?: Record<string, string>;
  interaction?: TheaterInteraction;
  revision?: number;
  htmlPages?: TheaterHtmlPage[];
  htmlStates?: Record<string, TheaterState>;
  htmlText?: Record<string, string>;
  htmlHistory?: { pageId: string; html: string; requestId: string; created: number }[];
}
export interface StylePreset {
  id: string;
  name: string;
  description: string;
  prompt: string;
  scope: "novel" | "chat" | "both";
  builtIn?: boolean;
}
export type InspirationDirection =
  "relationship" | "discovery" | "external" | "decision";
export interface InspirationOption {
  // Kept optional for rounds saved by versions before 1.6.
  direction?: InspirationDirection;
  title: string;
  text: string;
}
export interface Inspiration {
  options: InspirationOption[];
  sources: SourceRef[];
  created: number;
  selectedText?: string;
  contextKey?: string;
  feedback?: string;
}
export interface Paragraph {
  id: string;
  text: string;
  pin: boolean;
  public: boolean;
}
export interface Role {
  imageLook?: string;
  imageReferences?: import("./image-styles").CharacterImageReference[];
  imageAppearance?: string;
  imageReference?: string;
  photoHabit?: string;
  id: string;
  name: string;
  bio: string;
  persona: string;
  avatar: string;
  paragraphs: Paragraph[];
  sourceId?: string;
  updated: number;
}
export interface WorldEntry {
  id: string;
  title: string;
  text: string;
  type: "world" | "relationship" | "rule" | "fact";
  enabled: boolean;
  always: boolean;
  keywords: string[];
  roleIds: string[];
  match?: "any" | "all";
  storyIds: string[];
  knownBy: string[];
  audience: "all" | "roles" | "author";
}
export interface Story {
  relations?:import("./relations").Relation[];
  preferencesV4?:Record<string,string>;
  cover?:string;
  images?: import("./image-types").ImageSettings;
  kind: "novel" | "phone";
  id: string;
  title: string;
  background: string;
  roles: Role[];
  worldIds: string[];
  created: number;
  updated: number;
  archived?: boolean;
  draft: string;
  chatDraft: string;
  player: string;
  partner: string;
  length: string;
  style: string;
  stylePresetId?: string;
  theaterAuto?: boolean;
  theaterPresetIds?: string[];
  theaterDensity?: TheaterDensity;
  psychology: boolean;
  timelineMode?: "shared" | "strict";
  autoMemory: boolean;
  chatThreshold: number;
  novelThreshold: number;
  memoryCursor: number;
  memoryState: "idle" | "running" | "failed" | "interrupted";
  memoryError: string;
  nextRound?: number;
  contextWindowStart?: number;
  memoryAutoStart?: number;
  // Transient next-reply override; excluded from backups.
  memorySelection?: { token: string; ids: string[] };
  inspiration?: Inspiration;
  inspirationRequest?: string;
  inspirationRevision?: string;
}
export interface Fact {
  id: string;
  text: string;
  quote: string;
  knownBy: string[];
}
export interface Version {
  id: string;
  text: string;
  input: string;
  created: number;
  facts: Fact[];
  deleted?: boolean;
  visibility?: "inherit" | "author" | "facts";
}
export interface SceneEvent {
  id: string;
  storyId: string;
  seq: number;
  kind: "novel" | "message";
  origin?: "user" | "ai";
  speaker: string;
  participants: string[];
  input: string;
  text: string;
  facts: Fact[];
  versions: Version[];
  versionId: string;
  status: "complete" | "draft";
  raw: string;
  error: string;
  review: boolean;
  deleted: boolean;
  created: number;
  request?: ContextReport;
  previousRequests?: Record<string,ContextReport>;
  collapsed?: boolean;
  rewriteOf?: SourceRef;
  acceptedByAuthor?: boolean;
  visibility?: "inherit" | "author" | "facts";
  warnings?: string[];
  chatPending?: boolean;
  chatBatchId?: string;
  round?: number;
  theater?: {
    id: string;
    sourceVersionId: string;
    status: TheaterStatus;
    previousId?: string;
  };
}
export interface ChatBatch {
  id: string;
  storyId: string;
  player: string;
  partner: string;
  sources: SourceRef[];
  messages: string[];
  replyIds: string[];
  cutoff: number;
  status: "running" | "complete" | "failed" | "interrupted";
  created: number;
  updated: number;
  raw: string;
  error: string;
  request?: ContextReport;
}
export interface SourceRef {
  id: string;
  versionId: string;
}
export interface Memory {
  id: string;
  storyId: string;
  text: string;
  knownBy: string[];
  scope: "story" | "roles";
  sources: SourceRef[];
  status: "candidate" | "accepted" | "ignored" | "invalid" | "review";
  created: number;
  automatic?: boolean;
  kind?: "round";
  rounds?: number[];
  batchRounds?: number[];
  timelineMode?: "shared" | "strict";
}
export interface Profile {
  id: string;
  name: string;
  protocol: Protocol;
  url: string;
  model: string;
  stream: boolean;
  context: number;
  maxOutput: number;
  timeout: number;
  temperature?: number;
  // Missing values use the app's maximum; null keeps the model's own default.
  frequencyPenalty?: number | null;
  outputMode?: "auto" | "schema" | "json" | "compatible";
  cachePolicy?: "auto" | "off";
  prefixReuse?: "auto" | "on" | "off";
  remember: boolean;
  key?: string;
  testedAt?: number;
  testedWithoutKey?: boolean;
}
export interface Preferences {
  imageStylePresets?: import("./image-styles").ImageStyle[];
  imagePromptOverrides?: Partial<Record<"novel" | "phone", { enabled: boolean; text: string }>>;
  activeImageProfile?: string;
  id: "preferences";
  activeProfile: string;
  generatorProfileId?: string;
  generatorLegacyMigrated?: boolean;
  generatorConnection?: "inherit" | "dedicated";
  developer: boolean;
  dialogueCheck?: boolean;
  inspirationParagraphs?: number;
  novelContextRounds?: number;
  memoryIntervalRounds?: number;
  memoryAutoReadLimit?: number;
  stylePresets?: StylePreset[];
  theaterPresets?: TheaterPreset[];
  prompts: Partial<Record<PromptKind, { text: string; enabled: boolean }>>;
}
export interface Job {
  id: string;
  storyId: string;
  kind: PromptKind;
  eventId: string;
  inputVersion: string;
  status: "running" | "complete" | "failed" | "interrupted";
  created: number;
  error: string;
}
export interface Material {
  id: string;
  label: string;
  text: string;
  mandatory: boolean;
  priority: number;
  stable?: boolean;
  sources?: SourceRef[];
  excerpt?: boolean;
}
export interface ModelUsage {
  input?: number;
  output?: number;
  cachedInput?: number;
  uncachedInput?: number;
  cacheWriteInput?: number;
}
export interface ContextReport {
  archiveIds?: string[];
  system: string;
  user: string;
  included: Material[];
  omitted: Material[];
  estimate: number;
  limit: number;
  stablePrefix?: string;
  task?: string;
  messages?: PromptMessage[];
  prefixReuse?: {
    state:
      | "first"
      | "continued"
      | "settings"
      | "history"
      | "capacity"
      | "rewrite"
      | "window"
      | "selection";
    retainedMessages: number;
  };
  history?: {
    limit: number;
    sources: SourceRef[];
    recalled?: SourceRef[];
    rounds?: number[];
    windowStart?: number;
  };
  memoryContext?: {
    selected: string[];
    gaps: number[];
    selectionToken?: string;
    automaticLimit: number;
  };
  materialTokens?: {
    settings: number;
    memories: number;
    history: number;
    task: number;
  };
  taskSources?: SourceRef[];
  usage?: ModelUsage;
  durationMs?: number;
}
export interface PromptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
// Local transport history, deliberately excluded from story backups.
export interface PromptSession {
  id: string;
  storyId: string;
  config: string;
  messages: PromptMessage[];
  materials: Material[];
  covered: SourceRef[];
  events: Record<string, string>;
  memories: Record<string, string>;
  inputTokens?: number;
  windowStart?: number;
  selectedMemories?: string[];
}
export interface ModelResult {
  text: string;
  complete: boolean;
  reason: string;
  usage?: ModelUsage;
  durationMs?: number;
}
export const uid = () => crypto.randomUUID();
export const paragraphs = (
  text: string,
  previous: Paragraph[] = [],
): Paragraph[] =>
  text
    .split(/\n\s*\n/)
    .filter((x) => x.trim())
    .map(
      (text) =>
        previous.find((p) => p.text === text) || {
          id: uid(),
          text,
          pin: false,
          public: false,
        },
    );
