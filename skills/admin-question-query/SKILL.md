---
name: ont-admin-question-query
description: Retrieve questions by content, business domain, status, source type, priority, and org scope, with live consensus insight. Use when an admin wants to inspect pending questions, review consensus progress, or search the ontology validation backlog.
---

# Ontology Optimizer - Question Query (Admin)

## Objective
Search question records and explain their current processing / consensus state accurately.

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Parse the user request:
   - fuzzy search terms: `content`, `businessDomain`, optional path-like identifiers
   - exact filters: `status`, `sourceType`, `priority`, `severity`
   - scope: `orgId`
   - whether the user wants broad dashboard-style overview or record-by-record search
2. For broad status overviews, prefer `ont_question_dashboard`:
   - pass `businessDomain`, `sourceType`, `status`, and `orgId` when available
3. For targeted search, call `ont_query`:
   - `entity: "question"`
   - use `filter` for exact matches
   - use `contains` for fuzzy matches
   - pass `orgId` when the request is tenant-scoped
   - sort recent-first unless asked otherwise
4. For a single question or a small focused set, fetch live consensus details with one of:
   - `ont_get` + `includeConsensus: true`
   - `ont_consensus_calculate` when the user explicitly wants recalculation
5. Present results with the right vocabulary:
   - record `status` (`pending`, `consensus_reached`, `closed`)
   - live consensus fields such as `consensusPercentage`, `targetConsensus`, `minReplies`, `meetsMinReplies`, and `effectiveConsensusReached`
6. Suggest next actions only when useful:
   - no tasks assigned → suggest `ont_task_assign`
   - enough agreement but not enough replies → mention the min-replies gate
   - high-priority pending questions → highlight first

## Guardrails
- Do not fabricate question or consensus data.
- Distinguish cached question status from freshly calculated consensus when both are shown.
- Do not claim consensus reached unless the live result reports `effectiveConsensusReached: true`.
- When org scope matters, pass `orgId` instead of searching across tenants.
