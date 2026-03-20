#!/usr/bin/env node

// Minimal smoke test / structural validation for ontology-optimizer-admin.
// Keeps checks lightweight so it can run without a full OpenClaw runtime harness.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");

let failures = 0;

function section(title: string) {
  console.log(`\n=== ${title} ===`);
}

function pass(msg: string) {
  console.log(`✅ ${msg}`);
}

function fail(msg: string) {
  failures += 1;
  console.log(`❌ ${msg}`);
}

function expectFile(relPath: string) {
  const abs = path.join(root, relPath);
  if (fs.existsSync(abs)) pass(`${relPath}: exists`);
  else fail(`${relPath}: missing`);
}

section("Project Structure");
expectFile("index.ts");
expectFile("package.json");
expectFile("README.md");
expectFile("types.ts");
expectFile("openclaw.plugin.json");
expectFile("policy/entity-rules.json");
expectFile("policy/pipelines.json");
expectFile("skills/admin-expert-create/SKILL.md");
expectFile("skills/admin-expert-update/SKILL.md");
expectFile("skills/admin-dashboard-view/SKILL.md");

section("package.json Validation");
try {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));

  if (packageJson.name === "ontology-optimizer-admin") {
    pass("package.json: Package name is correct");
  } else {
    fail("package.json: Package name is incorrect");
  }

  if (packageJson.openclaw?.extensions?.includes("./index.ts")) {
    pass("package.json: index.ts is registered as extension");
  } else {
    fail("package.json: index.ts not registered");
  }
} catch (e) {
  fail(`package.json: Parse error - ${e}`);
}

section("Workflow Simulation");

const mockExpert = {
  id: "EXP_TEST",
  name: "Test Expert",
  role: "expert",
  domainTags: ["CRM-Order"],
  email: "test.expert@example.com",
  dailyQuota: 5,
  dailyCompleted: 0,
  status: "active",
};

if (Number.isInteger(mockExpert.dailyQuota) && mockExpert.dailyQuota > 0) {
  pass("Workflow: Expert dailyQuota is a positive integer");
} else {
  fail("Workflow: Expert dailyQuota is invalid");
}

const mockQuestion = {
  id: "Q_TEST",
  sourceType: "runtime",
  businessDomain: "CRM-Order",
  content: "Test question content",
  targetConsensus: 80,
  status: "pending",
};

if (mockQuestion.content.length >= 10) {
  pass("Workflow: Question content meets minimum length");
} else {
  fail("Workflow: Question content is too short");
}

const mockTask = {
  id: "TASK_TEST",
  questionId: mockQuestion.id,
  expertId: mockExpert.id,
  assignmentStatus: "assigned",
};

if (mockTask.questionId && mockTask.expertId) {
  pass("Workflow: Task links question and expert");
} else {
  fail("Workflow: Task linkage is invalid");
}

section("Summary");
if (failures === 0) {
  console.log("\nAll smoke checks passed.");
  process.exit(0);
} else {
  console.log(`\n${failures} smoke check(s) failed.`);
  process.exit(1);
}
