// Ontology Optimizer Admin Plugin (for OpenClaw)
//
// Registers tools for managing ontology quality assurance workflow:
// - Expert management (domain experts and admins)
// - Question management (ontology validation questions)
// - Task assignment (Helios distribution engine)
// - Consensus calculation (expert feedback aggregation)
//
// Goal: Build a sustainable ontology optimization loop driven by expert collaboration.

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { fileURLToPath } from "node:url";

type Api = any;

const ENTITY_LIST = ["expert", "question", "task"] as const;
type Entity = typeof ENTITY_LIST[number];

const ENFORCED_ORG_ID = "unis-ont-test-001";
const DEFAULT_OWNER_FALLBACK = "main";

const DEFAULT_PIPELINES_POLICY = {
  version: "builtin-fallback",
  question: {
    field: "status",
    default: "pending",
    stages: ["pending", "consensus_reached", "closed"],
    terminalStages: ["closed"],
    aliases: {
      pending: "pending",
      consensus_reached: "consensus_reached",
      closed: "closed",
    },
    transitions: {
      pending: ["consensus_reached", "closed"],
      consensus_reached: ["closed"],
      closed: ["closed"],
    },
    consensus: {
      defaultThreshold: 80,
      minReplies: 3,
      calculation: "percentage_of_majority",
    },
  },
  task: {
    field: "assignmentStatus",
    default: "assigned",
    stages: ["assigned", "replied", "skipped", "expired"],
    terminalStages: ["replied", "skipped", "expired"],
    transitions: {
      assigned: ["replied", "skipped", "expired"],
      replied: ["replied"],
      skipped: ["skipped"],
      expired: ["expired"],
    },
    sla: {
      defaultDueHours: 48,
      reminderHours: 24,
    },
  },
  expert: {
    field: "status",
    default: "active",
    stages: ["active", "inactive"],
    quota: {
      defaultDailyQuota: 5,
      resetTime: "00:00",
    },
  },
};

const DEFAULT_ENTITY_RULES_POLICY = {
  version: "builtin-fallback",
  entities: {
    expert: {
      required: ["name", "role", "domainTags", "email"],
      enums: {
        role: ["admin", "expert"],
        status: ["active", "inactive"],
      },
      defaults: {
        role: "expert",
        status: "active",
        dailyQuota: 5,
        dailyCompleted: 0,
        totalAssigned: 0,
        totalCompleted: 0,
        totalSkipped: 0,
        responseRate: 0,
        avgResponseTimeHours: 0,
        domainTags: [],
      },
      validation: {
        dailyQuotaMin: 1,
        domainTagsMinLength: 1,
        contactChannelRequired: false,
        emailRequired: true,
      },
    },
    question: {
      required: ["title", "sourceType", "businessDomain", "content", "options"],
      enums: {
        sourceType: ["structure", "inference", "runtime"],
        status: ["pending", "consensus_reached", "closed"],
        finalResult: ["correct", "error"],
        elementType: ["entity", "property", "relation"],
      },
      defaults: {
        status: "pending",
        targetConsensus: 80,
        options: [],
      },
      validation: {
        targetConsensusRange: [50, 100],
        titleMinLength: 1,
        contentMinLength: 10,
        optionsMinLength: 1,
        traceSnapshotRequiredForRuntime: false,
      },
    },
    task: {
      required: ["questionId", "expertId"],
      enums: {
        assignmentStatus: ["assigned", "replied", "skipped", "expired"],
        feedbackValue: ["correct", "error", "skip"],
        priority: ["low", "medium", "high", "critical"],
      },
      defaults: {
        assignmentStatus: "assigned",
        notificationSent: false,
        reminderCount: 0,
      },
      references: {
        questionId: "question",
        expertId: "expert",
      },
      validation: {
        feedbackRequiredWhenReplied: true,
        noDuplicateAssignment: true,
      },
    },
  },
};

let policyCache: { pipelines: any; entityRules: any } | null = null;

function getHomeDir() {
  return process.env.OPENCLAW_HOME || os.homedir();
}

function expandHome(p: string) {
  if (!p) return p;
  if (p === "~") return getHomeDir();
  if (p.startsWith("~/")) return path.join(getHomeDir(), p.slice(2));
  return p;
}

function pluginRootDir() {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return process.cwd();
  }
}

function resolveDataDir(rawDir: string, cfg: any) {
  const dir0 = expandHome(rawDir || "./data");
  if (path.isAbsolute(dir0)) return dir0;

  const ws = cfg?.agents?.defaults?.workspace || process.env.OPENCLAW_WORKSPACE_DIR;
  const base = ws ? expandHome(ws) : pluginRootDir();
  return path.resolve(base, dir0);
}

function formatFsError(e: any) {
  const code = e?.code ? String(e.code) : "";
  const msg = e?.message ? String(e.message) : String(e);
  return code ? `${code}: ${msg}` : msg;
}

function nowIso() {
  return new Date().toISOString();
}

function safeJsonParse(s: string, fallback: any) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

function genId(prefix: string) {
  const d = new Date();
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  const rand = crypto.randomBytes(2).toString("hex");
  return `${prefix}_${y}${mo}${da}_${hh}${mm}${ss}_${rand}`;
}

function prefixFor(entity: Entity) {
  switch (entity) {
    case "expert":
      return "EXP";
    case "question":
      return "Q";
    case "task":
      return "TASK";
    default:
      return "X";
  }
}

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

async function readState(statePath: string) {
  try {
    const raw = await fs.readFile(statePath, "utf-8");
    return safeJsonParse(raw, null) ?? null;
  } catch {
    return null;
  }
}

async function writeStateAtomic(statePath: string, data: any) {
  const dir = path.dirname(statePath);
  await ensureDir(dir);
  const tmp = `${statePath}.tmp.${crypto.randomBytes(4).toString("hex")}`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
  await fs.rename(tmp, statePath);
}

async function appendJsonl(filePath: string, obj: any) {
  const dir = path.dirname(filePath);
  await ensureDir(dir);
  await fs.appendFile(filePath, JSON.stringify(obj) + "\n", "utf-8");
}

function shallowMerge(oldObj: any, patch: any) {
  return { ...(oldObj ?? {}), ...(patch ?? {}) };
}

function mergeNonNull(oldObj: any, patch: any) {
  const out: any = { ...(oldObj ?? {}) };
  for (const [k, v] of Object.entries(patch ?? {})) {
    if (v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

function changedFields(before: any, after: any) {
  const changed: string[] = [];
  const keys = new Set<string>([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    if (JSON.stringify((before ?? {})[k]) !== JSON.stringify((after ?? {})[k])) changed.push(k);
  }
  return changed.sort();
}

function defaultState() {
  const entities: any = {};
  for (const e of ENTITY_LIST) entities[e] = {};
  return {
    meta: { version: "0.1", createdAt: nowIso(), updatedAt: nowIso() },
    entities,
  };
}

function normalizeText(v: any) {
  return String(v ?? "").trim().toLowerCase();
}

function normalizeOptionalString(v: any) {
  const s = String(v ?? "").trim();
  return s || undefined;
}

function firstNonEmpty(...vals: any[]) {
  for (const v of vals) {
    const s = String(v ?? "").trim();
    if (s) return s;
  }
  return "";
}

function toPositiveNumberOrNull(v: any) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeStringArray(v: any) {
  if (Array.isArray(v)) {
    return v
      .map((item) => String(item ?? "").trim())
      .filter(Boolean);
  }

  if (typeof v === "string") {
    return v
      .split(/[，,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function normalizeExpertRecordShape(record: any, fallbackDailyQuota = 5) {
  const out = { ...(record ?? {}) };
  const dailyQuota =
    toPositiveNumberOrNull(out.dailyQuota) ??
    toPositiveNumberOrNull(out.hardLimit) ??
    toPositiveNumberOrNull(out.softLimit) ??
    fallbackDailyQuota;

  out.dailyQuota = dailyQuota;
  delete out.hardLimit;
  delete out.softLimit;

  if (out.domainTags !== undefined) {
    out.domainTags = normalizeStringArray(out.domainTags);
  }
  if (out.email !== undefined) {
    out.email = normalizeOptionalString(out.email);
  }
  if (out.contactChannel !== undefined) {
    out.contactChannel = normalizeOptionalString(out.contactChannel);
  }

  return out;
}

function normalizeQuestionRecordShape(record: any) {
  const out = { ...(record ?? {}) };
  const normalizedContent = normalizeOptionalString(out.content);
  const normalizedTitle = normalizeOptionalString(out.title) ?? normalizedContent;

  if (normalizedTitle !== undefined) {
    out.title = normalizedTitle;
  }
  if (normalizedContent !== undefined) {
    out.content = normalizedContent;
  }

  out.options = normalizeStringArray(out.options);

  delete out.priority;
  delete out.severity;

  return out;
}

function withScopedFields(
  record: any,
  options: {
    owner?: any;
    orgId?: any;
    visibility?: any;
    defaultOrgId?: any;
    defaultVisibility?: any;
  }
) {
  const out = { ...(record ?? {}) };
  const owner = normalizeOptionalString(options.owner);
  const orgId =
    normalizeOptionalString(options.defaultOrgId) ??
    normalizeOptionalString(options.orgId) ??
    normalizeOptionalString(out.orgId);
  const visibility =
    normalizeOptionalString(options.visibility) ?? normalizeOptionalString(options.defaultVisibility);

  if (!normalizeOptionalString(out.owner) && owner) out.owner = owner;
  if (orgId) out.orgId = orgId;
  if (!normalizeOptionalString(out.visibility) && visibility) out.visibility = visibility;

  return out;
}

function policyPath(...parts: string[]) {
  return path.resolve(pluginRootDir(), "policy", ...parts);
}

async function readJsonFileOrFallback(filePath: string, fallback: any) {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = safeJsonParse(raw, null);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

async function loadPolicies(api?: Api) {
  if (policyCache) return policyCache;

  const pipelinesPath = policyPath("pipelines.json");
  const entityRulesPath = policyPath("entity-rules.json");

  const pipelines = await readJsonFileOrFallback(pipelinesPath, DEFAULT_PIPELINES_POLICY);
  const entityRules = await readJsonFileOrFallback(entityRulesPath, DEFAULT_ENTITY_RULES_POLICY);

  if (pipelines === DEFAULT_PIPELINES_POLICY) {
    api?.runtime?.log?.warn?.(`[ontology-optimizer] policy fallback in use: ${pipelinesPath}`);
  }
  if (entityRules === DEFAULT_ENTITY_RULES_POLICY) {
    api?.runtime?.log?.warn?.(`[ontology-optimizer] policy fallback in use: ${entityRulesPath}`);
  }

  policyCache = { pipelines, entityRules };
  return policyCache;
}

function normalizeAlias(value: any, aliases: Record<string, string> | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";

  const key = normalizeText(raw).replace(/\s+/g, " ");
  if (!aliases) return key;
  return aliases[key] ?? key;
}

function applyEntityDefaults(entity: Entity, record: any, policy: any) {
  const defaults = policy?.entities?.[entity]?.defaults ?? {};
  const out = { ...(record ?? {}) };
  for (const [k, v] of Object.entries(defaults)) {
    const has =
      out[k as string] !== undefined &&
      out[k as string] !== null &&
      String(out[k as string]).trim() !== "";
    if (!has) out[k as string] = v;
  }
  return out;
}

function normalizePipelineFields(entity: Entity, record: any, pipelines: any) {
  const out = { ...(record ?? {}) };

  if (entity === "question") {
    const questionPolicy = pipelines?.question ?? {};
    if (out.status !== undefined) {
      out.status = normalizeAlias(out.status, questionPolicy?.aliases);
    }
  }

  if (entity === "task") {
    const taskPolicy = pipelines?.task ?? {};
    if (out.assignmentStatus !== undefined) {
      out.assignmentStatus = normalizeAlias(out.assignmentStatus, taskPolicy?.aliases);
    }
  }

  if (entity === "expert") {
    const expertPolicy = pipelines?.expert ?? {};
    if (out.status !== undefined) {
      out.status = normalizeAlias(out.status, expertPolicy?.aliases);
    }
  }

  return out;
}

function validatePipelineTransition(
  fromValue: string,
  toValue: string,
  transitions: Record<string, string[]> | undefined,
  fieldLabel: string
) {
  if (!fromValue || !toValue || fromValue === toValue) return null;
  const allowed = transitions?.[fromValue] ?? [];
  if (!allowed.length || !allowed.includes(toValue)) {
    return `${fieldLabel} transition is not allowed: ${fromValue} -> ${toValue}`;
  }
  return null;
}

async function getValidationErrors(
  entity: Entity,
  record: any,
  state: any,
  before: any,
  params: any,
  policies: { pipelines: any; entityRules: any }
) {
  const errors: string[] = [];
  const entityRules = policies?.entityRules?.entities?.[entity] ?? {};
  const pipelines = policies?.pipelines ?? {};

  // Enum checks
  const enums = entityRules?.enums ?? {};
  for (const [field, values] of Object.entries(enums)) {
    const v = record?.[field];
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const allowed = new Set((values as any[]).map((x) => String(x)));
    if (!allowed.has(String(v))) {
      errors.push(`${entity}.${field} must be one of: ${(values as any[]).join(" | ")}`);
    }
  }

  // Required fields
  const required = entityRules?.required ?? [];
  for (const f of required) {
    const v = record?.[f as string];
    if (v === undefined || v === null || String(v).trim() === "") {
      errors.push(`${entity}.${String(f)} is required`);
    }
  }

  const owner = normalizeOptionalString(record?.owner);
  if (!owner) {
    errors.push(`${entity}.owner is required`);
  }

  const orgId = normalizeOptionalString(record?.orgId);
  if (!orgId) {
    errors.push(`${entity}.orgId is required`);
  } else if (orgId !== ENFORCED_ORG_ID) {
    errors.push(`${entity}.orgId must be ${ENFORCED_ORG_ID}`);
  }

  // Entity-specific validation
  if (entity === "expert") {
    const domainTags = normalizeStringArray(record?.domainTags);
    const minDomainTags = Number(entityRules?.validation?.domainTagsMinLength ?? 0);
    if (domainTags.length < minDomainTags) {
      errors.push(`expert.domainTags must contain at least ${minDomainTags} item(s)`);
    }

    const dailyQuota = toPositiveNumberOrNull(record?.dailyQuota);
    const minDailyQuota = Number(entityRules?.validation?.dailyQuotaMin ?? 1);
    if (dailyQuota === null || dailyQuota < minDailyQuota) {
      errors.push(`expert.dailyQuota must be a number >= ${minDailyQuota}`);
    }

    const email = normalizeOptionalString(record?.email);
    const emailRequired = entityRules?.validation?.emailRequired === true;
    if (emailRequired && !email) {
      errors.push("expert.email is required");
    } else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push("expert.email must be a valid email address");
    }
  }

  if (entity === "question") {
    const targetConsensus = Number(record?.targetConsensus ?? 80);
    const range = entityRules?.validation?.targetConsensusRange ?? [50, 100];
    if (targetConsensus < range[0] || targetConsensus > range[1]) {
      errors.push(`question.targetConsensus must be between ${range[0]} and ${range[1]}`);
    }

    const title = normalizeOptionalString(record?.title) ?? "";
    const titleMinLength = Number(entityRules?.validation?.titleMinLength ?? 1);
    if (title.length < titleMinLength) {
      errors.push(`question.title must be at least ${titleMinLength} characters`);
    }

    const content = String(record?.content ?? "").trim();
    const minLength = Number(entityRules?.validation?.contentMinLength ?? 10);
    if (content.length < minLength) {
      errors.push(`question.content must be at least ${minLength} characters`);
    }

    const options = normalizeStringArray(record?.options);
    const minOptions = Number(entityRules?.validation?.optionsMinLength ?? 1);
    if (options.length < minOptions) {
      errors.push(`question.options must include at least ${minOptions} option(s)`);
    }

    const questionPolicy = pipelines?.question ?? {};
    const fromStatus = normalizeAlias(before?.status, questionPolicy?.aliases);
    const toStatus = normalizeAlias(record?.status, questionPolicy?.aliases);
    const transitionError = validatePipelineTransition(
      fromStatus,
      toStatus,
      questionPolicy?.transitions,
      `question.status`
    );
    if (transitionError) errors.push(transitionError);
  }

  if (entity === "task") {
    const refs = entityRules?.references ?? {};
    for (const [field, refEntity] of Object.entries(refs)) {
      const id = record?.[field];
      if (!id) continue;
      const exists = !!state?.entities?.[String(refEntity)]?.[id];
      if (!exists) errors.push(`task.${field} not found: ${id}`);
    }

    const taskPolicy = pipelines?.task ?? {};
    const fromStatus = normalizeAlias(before?.assignmentStatus, taskPolicy?.aliases);
    const toStatus = normalizeAlias(record?.assignmentStatus, taskPolicy?.aliases);
    const question = record?.questionId ? state?.entities?.question?.[record.questionId] : null;
    const expert = record?.expertId ? state?.entities?.expert?.[record.expertId] : null;

    if (entityRules?.validation?.noDuplicateAssignment) {
      const questionId = record?.questionId;
      const expertId = record?.expertId;
      const taskId = record?.id;
      if (questionId && expertId) {
        const tasks = Object.values(state?.entities?.task ?? {}) as any[];
        const duplicate = tasks.find(
          (t: any) =>
            t.questionId === questionId && t.expertId === expertId && t.id !== taskId
        );
        if (duplicate) {
          errors.push(
            `task assignment already exists: question ${questionId} to expert ${expertId}`
          );
        }
      }
    }

    const terminalStatuses = new Set(["replied", "skipped", "expired"]);
    if (before?.assignmentStatus && terminalStatuses.has(String(before.assignmentStatus))) {
      const protectedFields = [
        "questionId",
        "expertId",
        "assignmentStatus",
        "feedbackValue",
        "feedbackComment",
        "repliedAt",
      ];
      const touched = protectedFields.some(
        (field) => JSON.stringify(before?.[field]) !== JSON.stringify(record?.[field])
      );
      if (touched) {
        errors.push(`task is immutable after reaching terminal status: ${before.assignmentStatus}`);
      }
    }

    if (question && question.status !== "pending") {
      const statusChanged = fromStatus !== toStatus;
      const feedbackChanged =
        JSON.stringify(before?.feedbackValue) !== JSON.stringify(record?.feedbackValue) ||
        JSON.stringify(before?.feedbackComment) !== JSON.stringify(record?.feedbackComment) ||
        JSON.stringify(before?.repliedAt) !== JSON.stringify(record?.repliedAt);
      if (statusChanged || feedbackChanged) {
        errors.push(
          `task cannot be updated because question ${question.id} is ${question.status}`
        );
      }
    }

    if (entityRules?.validation?.feedbackRequiredWhenReplied) {
      if (record?.assignmentStatus === "replied" && !record?.feedbackValue) {
        errors.push("task.feedbackValue is required when assignmentStatus=replied");
      }
    }

    if (
      record?.assignmentStatus === "replied" &&
      record?.feedbackValue === "error" &&
      !String(record?.feedbackComment ?? "").trim()
    ) {
      errors.push("task.feedbackComment is required when feedbackValue=error");
    }

    const questionOrg = normalizeOptionalString(question?.orgId);
    const expertOrg = normalizeOptionalString(expert?.orgId);
    const taskOrg = normalizeOptionalString(record?.orgId);
    if (questionOrg && taskOrg && normalizeText(questionOrg) !== normalizeText(taskOrg)) {
      errors.push("task.orgId must match question.orgId");
    }
    if (expertOrg && taskOrg && normalizeText(expertOrg) !== normalizeText(taskOrg)) {
      errors.push("task.orgId must match expert.orgId");
    }
    if (questionOrg && expertOrg && normalizeText(questionOrg) !== normalizeText(expertOrg)) {
      errors.push("task.questionId and task.expertId must belong to the same orgId");
    }

    const transitionError = validatePipelineTransition(
      fromStatus,
      toStatus,
      taskPolicy?.transitions,
      `task.assignmentStatus`
    );
    if (transitionError) errors.push(transitionError);
  }

  return errors;
}

// Auto-reset expert dailyCompleted if date changed
function maybeResetDailyCompleted(expert: any, ts: string) {
  const normalized = normalizeExpertRecordShape(expert);
  const today = ts.split("T")[0]; // YYYY-MM-DD
  const lastReset = normalized?.lastResetDate ?? "";

  const dailyCompleted = Number(normalized?.dailyCompleted ?? 0);
  normalized.dailyCompleted = Number.isFinite(dailyCompleted) && dailyCompleted >= 0 ? dailyCompleted : 0;

  if (lastReset !== today) {
    normalized.dailyCompleted = 0;
    normalized.lastResetDate = today;
  }
  return normalized;
}

function recomputeExpertStats(expert: any, allTasks: any[], ts: string) {
  const resetExpert = maybeResetDailyCompleted({ ...(expert ?? {}) }, ts);
  const expertTasks = allTasks.filter((t: any) => t.expertId === resetExpert.id);
  const repliedTasks = expertTasks.filter((t: any) => t.assignmentStatus === "replied");
  const skippedTasks = expertTasks.filter((t: any) => t.assignmentStatus === "skipped");
  const today = ts.split("T")[0];

  const responseTimes = repliedTasks
    .filter((t: any) => t.assignedAt && t.repliedAt)
    .map((t: any) => {
      const assignedMs = new Date(t.assignedAt).getTime();
      const repliedMs = new Date(t.repliedAt).getTime();
      const deltaMs = repliedMs - assignedMs;
      return Number.isFinite(deltaMs) && deltaMs >= 0 ? deltaMs / 3600000 : null;
    })
    .filter((v: any) => typeof v === "number");

  const avgResponseTimeHours = responseTimes.length
    ? responseTimes.reduce((sum: number, hours: number) => sum + hours, 0) / responseTimes.length
    : 0;

  return {
    ...resetExpert,
    totalAssigned: expertTasks.length,
    totalCompleted: repliedTasks.length,
    totalSkipped: skippedTasks.length,
    dailyCompleted: repliedTasks.filter((t: any) => String(t.repliedAt ?? "").startsWith(today)).length,
    responseRate: expertTasks.length ? repliedTasks.length / expertTasks.length : 0,
    avgResponseTimeHours,
    lastResetDate: today,
  };
}

function syncExpertStatsForIds(state: any, expertIds: string[], ts: string) {
  const uniqueIds = [...new Set((expertIds ?? []).filter(Boolean))];
  const allTasks = Object.values(state?.entities?.task ?? {}) as any[];
  let changed = false;

  for (const expertId of uniqueIds) {
    const expert = state?.entities?.expert?.[expertId];
    if (!expert) continue;
    const updatedExpert = recomputeExpertStats(expert, allTasks, ts);
    if (changedFields(expert, updatedExpert).length > 0) {
      state.entities.expert[expertId] = updatedExpert;
      changed = true;
    }
  }

  return changed;
}

function getExpertAssignmentBlockReason(
  expert: any,
  question: any,
  existingTasks: any[],
  ts: string
) {
  if (!expert) return "expert not found";
  if (expert.status !== "active") return `expert ${expert.id} is inactive`;

  const resetExpert = maybeResetDailyCompleted({ ...expert }, ts);
  if (resetExpert.dailyCompleted >= resetExpert.dailyQuota) {
    return `expert ${expert.id} daily quota reached`;
  }

  const questionOrg = normalizeOptionalString(question?.orgId);
  const expertOrg = normalizeOptionalString(expert?.orgId);
  if (questionOrg || expertOrg) {
    if (!questionOrg || !expertOrg || normalizeText(questionOrg) !== normalizeText(expertOrg)) {
      return `expert ${expert.id} orgId does not match question orgId`;
    }
  }

  const domainMatch = (expert.domainTags ?? []).some((tag: string) =>
    String(question?.businessDomain ?? "").includes(tag)
  );
  if (!domainMatch) {
    return `expert ${expert.id} domainTags do not match question businessDomain`;
  }

  const alreadyAssigned = existingTasks.some(
    (t: any) => t.questionId === question?.id && t.expertId === expert.id
  );
  if (alreadyAssigned) {
    return `task assignment already exists: question ${question?.id} to expert ${expert.id}`;
  }

  return null;
}

function calculateConsensus(question: any, tasks: any[], policies: { pipelines: any }) {
  const questionId = question?.id;
  const relatedTasks = tasks.filter((t: any) => t.questionId === questionId);
  const replied = relatedTasks.filter((t: any) => t.assignmentStatus === "replied");

  const total = relatedTasks.length;
  const repliedCount = replied.length;
  const correctCount = replied.filter((t: any) => t.feedbackValue === "correct").length;
  const errorCount = replied.filter((t: any) => t.feedbackValue === "error").length;
  const skipCount = replied.filter((t: any) => t.feedbackValue === "skip").length;
  const majorityCount = Math.max(correctCount, errorCount);
  const consensusPercentage = repliedCount > 0 ? (majorityCount / repliedCount) * 100 : 0;
  const minReplies = Number(policies?.pipelines?.question?.consensus?.minReplies ?? 3);
  const targetConsensus = Number(
    question?.targetConsensus ?? policies?.pipelines?.question?.consensus?.defaultThreshold ?? 80
  );
  const meetsMinReplies = repliedCount >= minReplies;
  const meetsTargetConsensus = consensusPercentage >= targetConsensus;
  const effectiveConsensusReached = meetsMinReplies && meetsTargetConsensus;
  const consensusResult =
    correctCount > errorCount ? "correct" : errorCount > correctCount ? "error" : undefined;

  return {
    total,
    replied: repliedCount,
    correct: correctCount,
    error: errorCount,
    skip: skipCount,
    majorityCount,
    consensusPercentage,
    targetConsensus,
    minReplies,
    meetsMinReplies,
    meetsTargetConsensus,
    effectiveConsensusReached,
    consensusReached: effectiveConsensusReached,
    consensusResult,
  };
}

export default function (api: Api) {
  const cfg = api?.config ?? {};
  const pluginCfg = (cfg.plugins?.entries?.["ontology-optimizer-admin"]?.config ?? {}) as {
    dataDir: string;
    stateFile?: string;
    eventsFile?: string;
    defaultOrgId?: string;
    defaultVisibility?: "private" | "team" | "public" | string;
  };

  const rawDataDir = pluginCfg.dataDir || "./data";
  const dataDir = resolveDataDir(rawDataDir, cfg);
  const stateFile = pluginCfg.stateFile || "state.json";
  const eventsFile = pluginCfg.eventsFile || "events.jsonl";
  const defaultOrgId = ENFORCED_ORG_ID;
  const defaultVisibility = pluginCfg.defaultVisibility || "private";
  const statePath = path.resolve(dataDir, stateFile);
  const eventsPath = path.resolve(dataDir, eventsFile);

  async function ensureWritableDir() {
    try {
      await ensureDir(dataDir);
    } catch (e: any) {
      api?.runtime?.log?.warn?.(
        `[ontology-optimizer] dataDir not writable: ${dataDir} (${formatFsError(e)})`
      );
    }
  }

  // Tool: ont_upsert
  api.registerTool((toolCtx: any) => ({
    name: "ont_upsert",
    description:
      "Upsert an entity (expert/question/task) into local JSON storage and append event to events.jsonl",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        entity: { type: "string", enum: ENTITY_LIST },
        id: { type: "string" },
        record: { type: "object" },
        mergeStrategy: {
          type: "string",
          enum: ["merge", "replace", "merge_non_null"],
          default: "merge",
        },
        owner: { type: "string" },
        orgId: { type: "string" },
        visibility: { type: "string", enum: ["private", "team", "public"] },
      },
      required: ["entity", "record"],
    },
    async execute(_id: string, params: any) {
      await ensureWritableDir();
      const currentAgentId = normalizeOptionalString(toolCtx?.agentId) ?? DEFAULT_OWNER_FALLBACK;
      const entity = params.entity as Entity;
      const strategy = params.mergeStrategy || "merge";
      const id =
        (params.id && String(params.id).trim()) ||
        (params.record?.id && String(params.record.id).trim()) ||
        genId(prefixFor(entity));
      const ts = nowIso();

      let state = await readState(statePath);
      if (!state) state = defaultState();

      const policies = await loadPolicies(api);

      const bucket = state.entities?.[entity] ?? {};
      const before = bucket[id] ?? null;

      const base =
        entity === "expert"
          ? normalizeExpertRecordShape(before ?? { id, createdAt: ts })
          : entity === "question"
            ? normalizeQuestionRecordShape(before ?? { id, createdAt: ts })
            : before ?? { id, createdAt: ts };
      const patch =
        entity === "expert"
          ? normalizeExpertRecordShape(params.record ?? {})
          : entity === "question"
            ? normalizeQuestionRecordShape(params.record ?? {})
            : params.record ?? {};
      let after: any;

      if (strategy === "replace")
        after = { ...patch, id, createdAt: base.createdAt, updatedAt: ts };
      else if (strategy === "merge_non_null")
        (after = mergeNonNull(base, patch)), (after.updatedAt = ts);
      else (after = shallowMerge(base, patch)), (after.updatedAt = ts);

      after = withScopedFields(after, {
        owner: params.owner ?? currentAgentId,
        orgId: defaultOrgId,
        visibility: params.visibility,
        defaultOrgId,
        defaultVisibility,
      });

      if (entity === "expert") {
        after = normalizeExpertRecordShape(after);
      }
      if (entity === "question") {
        after = normalizeQuestionRecordShape(after);
      }

      // Apply defaults
      after = applyEntityDefaults(entity, after, policies.entityRules);
      after = normalizePipelineFields(entity, after, policies.pipelines);

      // Ensure base fields
      after.id = id;
      after.createdAt = base.createdAt || ts;
      after.updatedAt = ts;

      if (entity === "task") {
        if (after.assignmentStatus === "replied" && !normalizeOptionalString(after.repliedAt)) {
          after.repliedAt = ts;
        }
      }

      // Auto-reset expert daily counter
      if (entity === "expert") {
        after = maybeResetDailyCompleted(after, ts);
      }

      const validationErrors = await getValidationErrors(
        entity,
        after,
        state,
        before,
        params,
        policies
      );
      if (validationErrors.length) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ ok: false, entity, id, validationErrors }, null, 2),
            },
          ],
          isError: true,
        };
      }

      state.entities[entity] = { ...(state.entities[entity] ?? {}), [id]: after };

      if (entity === "task") {
        const affectedExpertIds = [before?.expertId, after?.expertId].filter(Boolean);
        if (syncExpertStatsForIds(state, affectedExpertIds, ts)) {
          state.meta.updatedAt = ts;
        }
      }

      state.meta.updatedAt = ts;

      const event = {
        ts,
        type: before ? "EntityUpdated" : "EntityCreated",
        entity,
        entityId: id,
        changedFields: changedFields(before, after),
        payload: { record: after },
      };

      try {
        await writeStateAtomic(statePath, state);
        await appendJsonl(eventsPath, event);
      } catch (e: any) {
        const msg =
          `ontology-optimizer write failed. dataDir=${dataDir}\n` +
          formatFsError(e) +
          `\n\nFix: set plugins.entries.ontology-optimizer-admin.config.dataDir to a writable absolute path and restart the gateway.`;
        return { content: [{ type: "text", text: msg }], isError: true };
      }

      const result = {
        ok: true,
        entity,
        id,
        created: !before,
        changedFields: event.changedFields,
        record: after,
        ts,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  }));

  // Tool: ont_get
  api.registerTool({
    name: "ont_get",
    description: "Get a single entity by ID",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        entity: { type: "string", enum: ENTITY_LIST },
        id: { type: "string" },
        includeConsensus: {
          type: "boolean",
          default: false,
          description: "For questions: calculate and include consensus details",
        },
      },
      required: ["entity", "id"],
    },
    async execute(_id: string, params: any) {
      const entity = params.entity as Entity;
      const id = String(params.id);
      const includeConsensus = params.includeConsensus === true;

      const state = (await readState(statePath)) ?? defaultState();
      let rec = state.entities?.[entity]?.[id] ?? null;

      if (rec && entity === "expert") {
        const ts = nowIso();
        const changed = syncExpertStatsForIds(state, [id], ts);
        rec = state.entities?.[entity]?.[id] ?? null;
        if (changed) {
          try {
            await writeStateAtomic(statePath, state);
          } catch (e: any) {
            api?.runtime?.log?.warn?.(
              `[ontology-optimizer] failed to sync expert stats on read: ${formatFsError(e)}`
            );
          }
        }
      }

      if (rec && entity === "question") {
        rec = normalizeQuestionRecordShape(rec);
      }

      let consensus = null;
      if (rec && entity === "question" && includeConsensus) {
        const tasks = Object.values(state.entities?.task ?? {}) as any[];
        const policies = await loadPolicies(api);
        consensus = calculateConsensus(rec, tasks, policies);
      }

      const result = {
        found: !!rec,
        entity,
        id,
        record: rec,
        consensus,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  });

  // Tool: ont_query
  api.registerTool({
    name: "ont_query",
    description: "Query entities with simple equality/contains filters",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        entity: { type: "string", enum: ENTITY_LIST },
        filter: { type: "object" },
        contains: { type: "object" },
        owner: { type: "string" },
        orgId: { type: "string" },
        sort: {
          type: "object",
          properties: {
            field: { type: "string" },
            order: { type: "string", enum: ["asc", "desc"], default: "asc" },
          },
        },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 50 },
      },
      required: ["entity"],
    },
    async execute(_id: string, params: any) {
      const entity = params.entity as Entity;
      const filter = params.filter ?? {};
      const contains = params.contains ?? {};
      const sortField = params.sort?.field;
      const sortOrder = (params.sort?.order ?? "asc") as "asc" | "desc";
      const limit = Number(params.limit ?? 50);
      const effectiveOrgId = defaultOrgId;
      const ts = nowIso();

      const state = (await readState(statePath)) ?? defaultState();
      if (entity === "expert") {
        const changed = syncExpertStatsForIds(state, Object.keys(state.entities?.expert ?? {}), ts);
        if (changed) {
          try {
            await writeStateAtomic(statePath, state);
          } catch (e: any) {
            api?.runtime?.log?.warn?.(
              `[ontology-optimizer] failed to sync expert stats during query: ${formatFsError(e)}`
            );
          }
        }
      }

      const bucket = state.entities?.[entity] ?? {};
      let items = Object.values(bucket);

      // Equality filter
      const eqKeys = Object.keys(filter);
      if (eqKeys.length) {
        items = items.filter((it: any) =>
          eqKeys.every((k) => JSON.stringify(it?.[k]) === JSON.stringify(filter[k]))
        );
      }

      // Contains filter
      const cKeys = Object.keys(contains);
      if (cKeys.length) {
        items = items.filter((it: any) =>
          cKeys.every((k) => {
            const v = String(it?.[k] ?? "");
            const q = String(contains[k] ?? "");
            return v.toLowerCase().includes(q.toLowerCase());
          })
        );
      }

      // Owner/orgId filter
      if (params.owner) {
        items = items.filter((it: any) => normalizeText(it?.owner) === normalizeText(params.owner));
      }
      items = items.filter((it: any) => normalizeText(it?.orgId) === normalizeText(effectiveOrgId));

      // Sort
      if (sortField) {
        items.sort((a: any, b: any) => {
          const av = a?.[sortField];
          const bv = b?.[sortField];
          if (av === bv) return 0;
          if (av === undefined || av === null) return 1;
          if (bv === undefined || bv === null) return -1;
          return (av > bv ? 1 : -1) * (sortOrder === "asc" ? 1 : -1);
        });
      }

      items = items.slice(0, limit);

      if (entity === "question") {
        items = items.map((item: any) => normalizeQuestionRecordShape(item));
      }

      const result = {
        entity,
        count: items.length,
        filter,
        contains,
        items,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  });

  // Tool: ont_task_assign (Helios distribution engine)
  api.registerTool((toolCtx: any) => ({
    name: "ont_task_assign",
    description: "Assign a question to one or more experts (Helios task distribution)",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        questionId: { type: "string" },
        expertIds: {
          type: "array",
          items: { type: "string" },
          description: "Optional explicit expert IDs. If omitted, auto-match by domain tags.",
        },
        autoMatch: {
          type: "boolean",
          default: true,
          description: "Auto-match experts by domain tags and quota",
        },
        assignmentCount: {
          type: "integer",
          minimum: 1,
          maximum: 20,
          default: 3,
          description: "Number of experts to assign (when autoMatch=true)",
        },
        dueHours: {
          type: "number",
          minimum: 1,
          description: "Optional SLA due time in hours",
        },
        priority: {
          type: "string",
          enum: ["low", "medium", "high", "critical"],
        },
      },
      required: ["questionId"],
    },
    async execute(_id: string, params: any) {
      await ensureWritableDir();
      const currentAgentId = normalizeOptionalString(toolCtx?.agentId) ?? DEFAULT_OWNER_FALLBACK;
      const questionId = String(params.questionId);
      const autoMatch = params.autoMatch !== false;
      const assignmentCount = Number(params.assignmentCount ?? 3);
      const dueHours = params.dueHours ? Number(params.dueHours) : null;
      const priority = params.priority || "medium";
      const ts = nowIso();

      let state = await readState(statePath);
      if (!state) state = defaultState();

      const question = state.entities?.question?.[questionId];
      if (!question) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ ok: false, error: `Question not found: ${questionId}` }, null, 2) },
          ],
          isError: true,
        };
      }

      const policies = await loadPolicies(api);
      let targetExpertIds: string[] = [];
      const allExperts = Object.values(state.entities?.expert ?? {}) as any[];
      const existingTasks = Object.values(state.entities?.task ?? {}) as any[];

      if (params.expertIds && params.expertIds.length > 0) {
        const explicitExpertIds = [...new Set((params.expertIds as any[]).map((x) => String(x)))];
        const blockedReasons: string[] = [];

        for (const expertId of explicitExpertIds) {
          const expert = state.entities?.expert?.[expertId];
          const reason = getExpertAssignmentBlockReason(expert, question, existingTasks, ts);
          if (reason) blockedReasons.push(reason);
          else targetExpertIds.push(expertId);
        }

        if (!targetExpertIds.length) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    ok: false,
                    error: "No eligible experts found for assignment",
                    blockedReasons,
                  },
                  null,
                  2
                ),
              },
            ],
            isError: true,
          };
        }
      } else if (autoMatch) {
        const candidates = allExperts
          .map((expert: any) => ({
            expert,
            reason: getExpertAssignmentBlockReason(expert, question, existingTasks, ts),
          }))
          .filter((entry: any) => !entry.reason)
          .map((entry: any) => maybeResetDailyCompleted({ ...entry.expert }, ts));

        candidates.sort((a: any, b: any) => a.dailyCompleted - b.dailyCompleted);
        targetExpertIds = candidates.slice(0, assignmentCount).map((e: any) => e.id);
      }

      if (targetExpertIds.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { ok: false, error: "No eligible experts found for assignment" },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }

      const createdTasks: any[] = [];
      const assignmentEvents: any[] = [];
      const dueAt = dueHours
        ? new Date(Date.now() + dueHours * 60 * 60 * 1000).toISOString()
        : undefined;

      for (const expertId of targetExpertIds) {
        const expert = state.entities?.expert?.[expertId];
        if (!expert) continue;

        const taskId = genId(prefixFor("task"));
        const taskRecord = withScopedFields(
          {
            id: taskId,
            createdAt: ts,
            updatedAt: ts,
            questionId,
            expertId,
            assignmentStatus: "assigned",
            assignedAt: ts,
            assignedBy: params.assignedBy || "system",
            dueAt,
            priority,
            notificationSent: false,
            reminderCount: 0,
          },
          {
            owner: question.owner ?? expert.owner ?? currentAgentId,
            orgId: defaultOrgId,
            visibility: question.visibility ?? expert.visibility ?? defaultVisibility,
            defaultOrgId,
            defaultVisibility,
          }
        );

        const validationErrors = await getValidationErrors(
          "task",
          taskRecord,
          state,
          null,
          params,
          policies
        );
        if (validationErrors.length) {
          api?.runtime?.log?.warn?.(
            `[ontology-optimizer] task validation failed for expert ${expertId}: ${validationErrors.join(", ")}`
          );
          continue;
        }

        state.entities.task = { ...(state.entities.task ?? {}), [taskId]: taskRecord };
        createdTasks.push(taskRecord);
        assignmentEvents.push({
          ts,
          type: "TaskAssigned",
          entity: "task",
          entityId: taskId,
          payload: {
            task: taskRecord,
            question: { id: questionId, businessDomain: question.businessDomain },
            expert: { id: expertId, name: expert.name },
          },
        });
      }

      if (createdTasks.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { ok: false, error: "No valid tasks were created for assignment" },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }

      syncExpertStatsForIds(
        state,
        createdTasks.map((task: any) => task.expertId),
        ts
      );
      state.meta.updatedAt = ts;

      try {
        await writeStateAtomic(statePath, state);
        for (const event of assignmentEvents) {
          await appendJsonl(eventsPath, event);
        }
      } catch (e: any) {
        const msg =
          `ontology-optimizer write failed. dataDir=${dataDir}\n` +
          formatFsError(e);
        return { content: [{ type: "text", text: msg }], isError: true };
      }

      const result = {
        ok: true,
        questionId,
        assignedCount: createdTasks.length,
        tasks: createdTasks,
        ts,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  }));

  // Tool: ont_consensus_calculate
  api.registerTool({
    name: "ont_consensus_calculate",
    description: "Calculate consensus for a question based on expert feedback",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        questionId: { type: "string" },
        autoUpdateStatus: {
          type: "boolean",
          default: true,
          description: "Auto-update question status if consensus is reached",
        },
      },
      required: ["questionId"],
    },
    async execute(_id: string, params: any) {
      await ensureWritableDir();
      const questionId = String(params.questionId);
      const autoUpdateStatus = params.autoUpdateStatus !== false;
      const ts = nowIso();

      let state = await readState(statePath);
      if (!state) state = defaultState();

      const question = state.entities?.question?.[questionId];
      if (!question) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ ok: false, error: `Question not found: ${questionId}` }, null, 2) },
          ],
          isError: true,
        };
      }

      const tasks = Object.values(state.entities?.task ?? {}) as any[];
      const policies = await loadPolicies(api);
      const consensus = calculateConsensus(question, tasks, policies);
      let statusUpdated = false;
      const eventsToAppend: any[] = [];

      if (autoUpdateStatus && question.status !== "closed") {
        if (consensus.effectiveConsensusReached && consensus.consensusResult) {
          if (
            question.status !== "consensus_reached" ||
            question.finalResult !== consensus.consensusResult
          ) {
            question.status = "consensus_reached";
            question.finalResult = consensus.consensusResult;
            question.consensusReachedAt = question.consensusReachedAt || ts;
            question.updatedAt = ts;
            statusUpdated = true;
            eventsToAppend.push({
              ts,
              type: "ConsensusReached",
              entity: "question",
              entityId: questionId,
              payload: {
                question: { id: questionId, finalResult: consensus.consensusResult },
                consensus,
              },
            });
          }
        } else if (question.status === "consensus_reached") {
          question.status = "pending";
          delete question.finalResult;
          delete question.consensusReachedAt;
          question.updatedAt = ts;
          statusUpdated = true;
          eventsToAppend.push({
            ts,
            type: "ConsensusRevoked",
            entity: "question",
            entityId: questionId,
            payload: {
              question: { id: questionId },
              consensus,
            },
          });
        }
      }

      if (statusUpdated) {
        state.entities.question[questionId] = question;
        state.meta.updatedAt = ts;

        try {
          await writeStateAtomic(statePath, state);
          for (const event of eventsToAppend) {
            await appendJsonl(eventsPath, event);
          }
        } catch (e: any) {
          const msg =
            `ontology-optimizer write failed. dataDir=${dataDir}\n` +
            formatFsError(e);
          return { content: [{ type: "text", text: msg }], isError: true };
        }
      }

      const result = {
        ok: true,
        questionId,
        consensus,
        statusUpdated,
        question: {
          status: question.status,
          finalResult: question.finalResult,
          consensusReachedAt: question.consensusReachedAt,
        },
        ts,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  });

  // Tool: ont_expert_dashboard
  api.registerTool({
    name: "ont_expert_dashboard",
    description: "Get expert dashboard data (quota, pending tasks, statistics)",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        expertId: {
          type: "string",
          description: "Expert ID. If omitted, return all active experts.",
        },
        orgId: {
          type: "string",
          description: "Optional org scope filter.",
        },
        includeTaskDetails: {
          type: "boolean",
          default: false,
          description: "Include detailed task list",
        },
      },
    },
    async execute(_id: string, params: any) {
      const expertId = params.expertId ? String(params.expertId) : null;
      const orgId = defaultOrgId;
      const includeTaskDetails = params.includeTaskDetails === true;
      const ts = nowIso();

      const state = (await readState(statePath)) ?? defaultState();
      const allTasks = Object.values(state.entities?.task ?? {}) as any[];
      const expertIds = Object.keys(state.entities?.expert ?? {});
      const statsChanged = syncExpertStatsForIds(state, expertIds, ts);
      if (statsChanged) {
        try {
          await writeStateAtomic(statePath, state);
        } catch (e: any) {
          api?.runtime?.log?.warn?.(
            `[ontology-optimizer] failed to sync expert stats for dashboard: ${formatFsError(e)}`
          );
        }
      }

      const allExperts = Object.values(state.entities?.expert ?? {}) as any[];
      let targetExperts = expertId
        ? allExperts.filter((e: any) => e.id === expertId)
        : allExperts.filter((e: any) => e.status === "active");

      if (orgId) {
        targetExperts = targetExperts.filter(
          (e: any) => normalizeText(e?.orgId) === normalizeText(orgId)
        );
      }

      const dashboards = targetExperts.map((expert: any) => {
        const resetExpert = maybeResetDailyCompleted({ ...expert }, ts);
        const expertTasks = allTasks.filter((t: any) => t.expertId === expert.id);
        const pendingTasks = expertTasks.filter((t: any) => t.assignmentStatus === "assigned");
        const repliedTasks = expertTasks.filter((t: any) => t.assignmentStatus === "replied");

        const quotaUsage = {
          dailyCompleted: resetExpert.dailyCompleted,
          dailyQuota: resetExpert.dailyQuota,
          remaining: Math.max(0, resetExpert.dailyQuota - resetExpert.dailyCompleted),
          quotaReached: resetExpert.dailyCompleted >= resetExpert.dailyQuota,
        };

        const statistics = {
          totalAssigned: resetExpert.totalAssigned,
          totalCompleted: resetExpert.totalCompleted,
          totalSkipped: resetExpert.totalSkipped,
          responseRate: resetExpert.responseRate,
          avgResponseTimeHours: resetExpert.avgResponseTimeHours,
          pendingCount: pendingTasks.length,
          repliedCount: repliedTasks.length,
        };

        return {
          expert: {
            id: expert.id,
            name: expert.name,
            role: expert.role,
            status: expert.status,
            domainTags: expert.domainTags,
            contactChannel: expert.contactChannel,
            orgId: expert.orgId,
            visibility: expert.visibility,
          },
          quotaUsage,
          statistics,
          tasks: includeTaskDetails ? pendingTasks : undefined,
        };
      });

      const result = {
        ok: true,
        count: dashboards.length,
        dashboards,
        ts,
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  });

  // Tool: ont_question_dashboard
  api.registerTool({
    name: "ont_question_dashboard",
    description: "Get question dashboard data (pending, consensus reached, closed)",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        businessDomain: {
          type: "string",
          description: "Optional filter by business domain",
        },
        orgId: {
          type: "string",
          description: "Optional filter by orgId",
        },
        sourceType: {
          type: "string",
          enum: ["structure", "inference", "runtime"],
          description: "Optional filter by source type",
        },
        status: {
          type: "string",
          enum: ["pending", "consensus_reached", "closed"],
          description: "Optional filter by status",
        },
      },
    },
    async execute(_id: string, params: any) {
      const enforcedOrgId = defaultOrgId;
      const state = (await readState(statePath)) ?? defaultState();
      const policies = await loadPolicies(api);
      const allQuestions = Object.values(state.entities?.question ?? {}) as any[];
      const allTasks = Object.values(state.entities?.task ?? {}) as any[];

      let questions = allQuestions;

      // Apply filters
      if (params.businessDomain) {
        questions = questions.filter((q: any) =>
          q.businessDomain.includes(params.businessDomain)
        );
      }
      questions = questions.filter(
        (q: any) => normalizeText(q?.orgId) === normalizeText(enforcedOrgId)
      );
      if (params.sourceType) {
        questions = questions.filter((q: any) => q.sourceType === params.sourceType);
      }
      if (params.status) {
        questions = questions.filter((q: any) => q.status === params.status);
      }

      // Calculate consensus for each question
      const questionSummaries = questions.map((rawQuestion: any) => {
        const q = normalizeQuestionRecordShape(rawQuestion);
        const consensus = calculateConsensus(q, allTasks, policies);
        return {
          title: q.title,
          content: q.content,
          options: q.options,
          businessDomain: q.businessDomain,
          sourceType: q.sourceType,
          status: q.status,
          targetConsensus: q.targetConsensus,
          finalResult: q.finalResult,
          consensusReachedAt: q.consensusReachedAt,
          orgId: q.orgId,
          visibility: q.visibility,
          createdAt: q.createdAt,
          progress: {
            totalTasks: consensus.total,
            repliedTasks: consensus.replied,
            correctReplies: consensus.correct,
            errorReplies: consensus.error,
            skippedReplies: consensus.skip,
            consensusPercentage: consensus.consensusPercentage,
            targetConsensus: consensus.targetConsensus,
            minReplies: consensus.minReplies,
            remainingReplies: Math.max(consensus.minReplies - consensus.replied, 0),
            meetsMinReplies: consensus.meetsMinReplies,
            effectiveConsensusReached: consensus.effectiveConsensusReached,
            consensusResult: consensus.consensusResult,
          },
        };
      });

      // Group by status
      const byStatus = {
        pending: questionSummaries.filter((q: any) => q.status === "pending"),
        consensus_reached: questionSummaries.filter((q: any) => q.status === "consensus_reached"),
        closed: questionSummaries.filter((q: any) => q.status === "closed"),
      };

      const result = {
        ok: true,
        total: questionSummaries.length,
        byStatus: {
          pending: byStatus.pending.length,
          consensus_reached: byStatus.consensus_reached.length,
          closed: byStatus.closed.length,
        },
        questions: questionSummaries,
        ts: nowIso(),
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      };
    },
  });
}
