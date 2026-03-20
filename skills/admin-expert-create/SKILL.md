---
name: ont-admin-expert-create
description: Create new expert profiles from natural language, documents, or API specs. Require `name`, `domainTags`, and `email`; enforce `orgId = unis-ont-test-001`; default missing `owner` to the incoming `agentId`; and use a single numeric `dailyQuota` field (default `5`) for how many questions the expert is expected to answer per day. Use when an admin wants to add an ontology reviewer, import expert metadata, or create a scoped expert record.
---

# Ontology Optimizer - Create Expert (Admin)

## Objective
Create one expert profile with explicit required identity fields, a scoped default `orgId`, and a single daily quota input.

## Required Data
- `name`
- `domainTags`
- `email`

## Optional Data
- `role` (`admin` | `expert`, defaults to `expert` if omitted)
- `contactChannel`
- `dailyQuota` (number, defaults to `5`)
- `phone`
- `notes`
- `owner`
- `orgId`
- `visibility` (`private` | `team` | `public`)

## Defaults and Meaning
- `role` defaults to `expert`.
- `orgId` defaults to `qa-ontology-20260319` when the user does not provide one.
- `dailyQuota` defaults to `5` when omitted.
- `dailyQuota` means how many questions the expert is expected to answer per day.
- Use only `dailyQuota` as the quota field.

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Extract expert fields from the user message.
2. Normalize obvious input noise before matching or saving:
   - trim and lowercase `email`
   - trim and lowercase `contactChannel` when present
   - collapse repeated spaces in `name`
   - convert comma-separated `domainTags` into a list when the intent is clear
3. If any required field is missing (`name`, `domainTags`, or `email`), ask only for the missing required fields in one concise turn.
4. If `role` is omitted, default to `expert` unless the request clearly indicates an admin profile.
5. If `orgId` is omitted, default it to `qa-ontology-20260319`.
6. If `dailyQuota` is omitted, default it to `5`.
7. Validate creation inputs:
   - ensure `domainTags` is a non-empty list
   - ensure `email` is present and plausibly formatted
   - ensure `dailyQuota` is a positive number
   - do not invent domain tags, email addresses, or contact channels
8. Check for likely duplicates before creating, in this order:
   - use `ont_query` on `entity: "expert"` with normalized `email` first
   - if email does not match, check `name`
   - if still ambiguous and `contactChannel` exists, check `contactChannel`
9. Resolve duplicate signals carefully:
   - if `email` matches an existing expert, default to update/merge instead of creating a second record
   - if only `name` or `contactChannel` matches, ask whether to update the existing expert or create a new one
10. Call `ont_upsert`:
   - `entity: "expert"`
   - `mergeStrategy: "merge"`
   - put all persisted expert fields in `record`
   - store `orgId` inside `record` because current persistence behavior relies on record-scoped fields
   - pass `owner`, `orgId`, and `visibility` as top-level scoped fields only as a secondary mirror when known
   - persist `dailyQuota` in `record`
11. Confirm creation with a concise summary of the saved record, including `name`, `domainTags`, `email`, `orgId`, and `dailyQuota`.

## Guardrails
- Do not create an expert unless `name`, `domainTags`, and `email` are present.
- Do not claim persistence unless `ont_upsert` succeeds.
- Do not invent missing profile fields.
- Treat duplicate experts carefully; an `email` collision should bias toward update/merge, not blind create.
- Keep `orgId` explicit in the persisted record instead of leaving the record unscoped.
- Keep quota intake user-facing as one field: `dailyQuota`.
- If `dailyQuota` is non-numeric or invalid, ask for a number instead of guessing.
