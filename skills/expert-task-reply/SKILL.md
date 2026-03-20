---
name: ont-expert-task-reply
description: Submit an expert response for a specific ontology task, including correct/error/skip outcomes, required reasoning for error reports, and fresh consensus recalculation. Use when an expert is replying to an assigned validation task.
---

# Ontology Optimizer - Task Reply (Expert)

## Objective
Record a task outcome safely and refresh question consensus using the current tool behavior.

## Required Data
- `taskId`
- `feedbackValue` (`correct` | `error` | `skip`)

## Optional Data
- `feedbackComment`

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Extract `taskId` and the intended outcome from the user message.
2. Map natural language to the tool-safe outcome:
   - "correct", "looks good", "no issue" → `feedbackValue: "correct"`
   - "error", "wrong", "incorrect" → `feedbackValue: "error"`
   - "skip", "not sure", "need more info" → `feedbackValue: "skip"`
3. Verify the task first with `ont_get`:
   - `entity: "task"`
   - confirm the task exists
   - inspect current `assignmentStatus` and `questionId`
4. Enforce reply semantics:
   - for `correct` / `error`: write `assignmentStatus: "replied"`
   - for `skip`: write `assignmentStatus: "skipped"` and optionally `feedbackValue: "skip"`
   - require `feedbackComment` when `feedbackValue = "error"`
5. Call `ont_upsert` on the task:
   - `entity: "task"`
   - `id: taskId`
   - `mergeStrategy: "merge"`
   - include the terminal status and feedback fields
   - include `repliedAt` when the task is actually being replied to (`correct` / `error`)
6. Refresh question state with `ont_consensus_calculate` using the task's `questionId`.
7. Report the outcome clearly:
   - task saved as replied vs skipped
   - live consensus percentage
   - target threshold
   - `minReplies` / `meetsMinReplies`
   - whether `effectiveConsensusReached` is true
   - final result only if consensus is truly reached

## Consensus Notes
- Raw agreement is based on majority opinion among replied tasks.
- Effective consensus requires both:
  - enough agreement to meet `targetConsensus`
  - enough replies to meet `minReplies`
- `consensus_reached` should be treated as valid only when the live calculation reports `effectiveConsensusReached: true`.
- Skipped / expired tasks are terminal but should not be presented as successful replies.

## Guardrails
- Do not update a missing task.
- Do not update a task that is already in a terminal state.
- Require `feedbackComment` when the expert reports `error`.
- Use `assignmentStatus: "skipped"` for skip outcomes; do not treat skip as a normal reply.
- Do not claim consensus reached unless the recalculation confirms it.
