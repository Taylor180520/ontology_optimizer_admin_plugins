---
name: ont-admin-expert-remind
description: Review an expert's pending ontology tasks and send or prepare a reminder message, while updating reminder counters and avoiding inactive or taskless experts. Use when an admin wants to nudge experts about overdue or pending validation work.
---

# Ontology Optimizer - Expert Reminder (Admin)

## Objective
Nudge an expert about pending assigned tasks without spamming inactive users or claiming delivery that did not happen.

## Required Data
- `expertId` or `expertName`

## Optional Data
- `taskId` (focus on one task)
- `message` (custom wording)
- `channel` (override the expert's preferred contact channel)
- `orgId` (when the request is tenant-scoped)

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Resolve the target expert:
   - use `ont_get` when `expertId` is provided
   - otherwise use `ont_query` by `name`, and apply `orgId` when available
2. Stop early if the expert is inactive.
3. Query pending tasks:
   - `ont_query`
   - `entity: "task"`
   - `filter: { expertId, assignmentStatus: "assigned" }`
   - pass `orgId` when relevant
4. If `taskId` is specified, narrow the reminder to that task.
5. If there are no pending tasks, say so and do not send anything.
6. Build a concise reminder message:
   - pending task count
   - highest-priority or nearest-due items
   - custom message if the user supplied one
7. Delivery rule:
   - there is no dedicated ontology reminder tool in this plugin
   - if the host environment has a real outbound channel mapping for this expert, use it
   - otherwise return a reminder draft / payload for manual or external delivery
8. Only if real delivery succeeds, update each reminded task with `ont_upsert`:
   - increment `reminderCount`
   - set `lastReminderAt`
9. Confirm what happened: sent vs draft only, how many tasks were included, and which channel was used.

## Guardrails
- Do not send reminders to inactive experts.
- Do not send reminders when there are no pending assigned tasks.
- Avoid spam; if reminder history is visible, prefer not to exceed 3 reminders per task without explicit instruction.
- Do not claim a reminder was sent unless the outbound action actually succeeded.
- Do not update reminder counters for draft-only reminders.
- Prefer org-scoped queries when the expert directory is multi-tenant.
