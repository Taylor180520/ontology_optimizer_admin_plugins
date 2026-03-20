---
name: ont-admin-dashboard-view
description: Get expert and question dashboard snapshots, including quota usage, pending task load, org-scoped question counts, and live consensus progress. Use when an admin wants an overview rather than record-by-record query.
---

# Ontology Optimizer - Admin Dashboard View

## Objective
Provide a fast operational overview of expert workload and question progress.

## Dashboard Types

### 1. Expert Dashboard
Use `ont_expert_dashboard` when the user wants workload, quota, or completion visibility.

**Key parameters**
- `expertId` (optional; omit for all active experts)
- `orgId` (optional; strongly prefer when the view is tenant-scoped)
- `includeTaskDetails` (optional)

**What to highlight**
- quota pressure (`dailyCompleted`, `dailyQuota`, `remaining`, `quotaReached`)
- pending-task count
- response rate and average response time
- active vs inactive context when relevant

### 2. Question Dashboard
Use `ont_question_dashboard` when the user wants backlog / consensus visibility.

**Key parameters**
- `businessDomain` (optional)
- `orgId` (optional)
- `sourceType` (`structure` | `inference` | `runtime`)
- `status` (`pending` | `consensus_reached` | `closed`)

**What to highlight**
- pending vs resolved volume
- high-priority pending questions
- questions near target consensus
- questions blocked by the minimum-replies rule

## AI-Native Reasoning Mode
- Interpret user intent semantically; do not require exact trigger phrases.
- Accept natural language, fragmented input, and mixed order of details.
- Ask clarifying questions only when required data or safety constraints are missing.
- Prefer adaptive responses over rigid scripts while preserving data integrity.

## Procedure
Use this as a strategy checklist, not a rigid script.

1. Decide whether the user wants:
   - expert dashboard
   - question dashboard
   - or both in one summary
2. Apply scope and filters from context:
   - `orgId`
   - domain
   - source type
   - status
   - specific expert
3. Call the appropriate dashboard tool(s).
4. Summarize the results in plain language:
   - who is overloaded
   - which questions are stuck
   - what needs immediate attention
5. Offer a practical next step when it is obvious:
   - redistribute tasks
   - assign more experts
   - review high-priority pending items

## Guardrails
- Do not fabricate dashboard data.
- Include the effective scope used, especially `orgId`, when that affects interpretation.
- Treat dashboard output as current-at-read-time and mention freshness when useful.
- If the dashboard is empty, explain whether that means “no records” or “filters too narrow.”
