---
name: ont-expert-question-query
description: Query the current expert's own assigned, replied, skipped, or expired tasks, with optional time filtering and question context. Use when an expert asks what they need to do next or wants their task history.
---

# Ontology Optimizer - Question Query (Expert)

## Objective
Show the current expert only their own task list, with enough question context to act.

## Required Data
- `expertId` (usually inferred from context)

## Optional Data
- `assignmentStatus` (`assigned` | `replied` | `skipped` | `expired`)
- `timeRange` (`today` | `this_week` | `this_month` | `all`)
- `includeQuestionDetails` (default true)
- `orgId` (when context is tenant-scoped)

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Identify the current expert:
   - infer `expertId` from context when possible
   - if ambiguous, ask a short clarifying question
2. Parse the request:
   - pending work → `assignmentStatus: "assigned"`
   - completed history → `assignmentStatus: "replied"`
   - skipped / expired → corresponding terminal status
3. Query tasks with `ont_query`:
   - `entity: "task"`
   - `filter: { expertId, assignmentStatus }` when a status is requested
   - pass `orgId` when relevant
   - sort by `assignedAt desc`
4. Apply any time-window filtering after retrieval if needed.
5. If `includeQuestionDetails` is true, fetch each related question with `ont_get`.
6. Present the result grouped by status, emphasizing:
   - pending tasks due soonest
   - high-priority questions
   - recent replies / skips for history requests
7. Suggest the next best task only when it is obvious.

## Guardrails
- Only show tasks belonging to the resolved current expert.
- When org scope matters, keep question and task results inside the same tenant.
- Do not fabricate task or question details.
- Treat terminal tasks (`replied`, `skipped`, `expired`) as history, not actionable work.
