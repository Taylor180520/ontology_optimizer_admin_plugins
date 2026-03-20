---
name: ont-admin-expert-query
description: Query expert profiles by name, role, status, domain tags, org scope, and workload. Use when an admin needs the expert directory, wants to find active/inactive reviewers, or wants quota and pending-task visibility.
---

# Ontology Optimizer - Expert Query (Admin)

## Objective
Retrieve expert profiles and, when needed, enrich them with live workload data.

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Parse the user request:
   - exact filters: `role`, `status`, `orgId`
   - fuzzy search: `name`, `domainTags`, `notes`, `contactChannel`, `email`
   - whether the user wants directory data only or also live workload data
2. Call `ont_query`:
   - `entity: "expert"`
   - use `filter` for exact matches such as `role` / `status`
   - use `contains` for fuzzy matches such as `name` / `domainTags`
   - pass `orgId` when the query is tenant-specific
   - sort by `name` unless the user asks for another order
3. If the user asks about quotas, pending work, or performance, enrich results with `ont_expert_dashboard`:
   - use `expertId` for a single expert
   - or `orgId` for a scoped dashboard view
4. Present results in natural language:
   - who is active vs inactive
   - domain coverage
   - quota / pending-task pressure when dashboard data is requested
5. Suggest next actions only when useful:
   - no expert for a domain → suggest creating one
   - overloaded expert → suggest redistributing work
   - inactive expert with backlog → suggest reassignment review

## Guardrails
- Do not fabricate expert data.
- Use `ont_query` for directory records and `ont_expert_dashboard` for live workload statistics.
- When org scope matters, pass `orgId` instead of mixing experts across tenants.
- If no experts are found, suggest adjusting filters before assuming the directory is empty.
