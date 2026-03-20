---
name: ont-admin-expert-update
description: Modify an existing expert profile, including domain tags, daily quota, status changes, and scoped metadata. Use when an admin wants to adjust reviewer coverage, deactivate/reactivate an expert, or update contact details with pending-task awareness.
---

# Ontology Optimizer - Expert Update (Admin)

## Objective
Update an expert safely, especially when status changes affect active assignments.

## Required Data
- `expertId` or `expertName`

## Optional Data
- `domainTags`
- `dailyQuota`
- `status` (`active` | `inactive`)
- `contactChannel`
- `email`
- `phone`
- `notes`
- `owner`
- `orgId`
- `visibility`

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Resolve the target expert:
   - `ont_get` if `expertId` is known
   - otherwise `ont_query` by `name`, ideally with `orgId` when scoped
2. Capture the requested changes.
3. Validate the update before writing:
   - ensure `dailyQuota` is a positive number when quota is changed
   - ensure `domainTags` stays non-empty when domain coverage is changed
   - if changing `status` to `inactive`, query pending tasks first via `ont_query`
4. If deactivation would strand pending tasks, warn clearly and ask for confirmation before proceeding.
5. Call `ont_upsert`:
   - `entity: "expert"`
   - `id: expertId`
   - prefer `mergeStrategy: "merge_non_null"` for partial updates
   - place profile changes in `record`
   - pass scoped fields (`owner`, `orgId`, `visibility`) only when intentionally changing them
6. Show a concise before/after summary of the fields that changed.
7. If the expert was deactivated and still has pending tasks, explicitly recommend reassignment.

## Guardrails
- Do not update a non-existent expert.
- Do not allow invalid `dailyQuota` settings.
- Do not silently deactivate an expert with pending tasks; warn first and ask for confirmation.
- Do not claim success unless `ont_upsert` succeeds.
- Preserve existing data unless the user clearly asked to replace it.
