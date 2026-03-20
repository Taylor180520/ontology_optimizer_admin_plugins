# Ontology Optimizer Admin Plugin (for OpenClaw)

This plugin implements a sustainable ontology quality assurance engine that drives continuous optimization through expert collaboration.

## Core Problem

After initial ontology construction, knowledge bases suffer from "no continuous maintenance" - ontologies drift from reality as business evolves, but lack effective mechanisms to engage domain experts in validation and updates. Quality degrades over time.

## Solution

Build a "problem-driven optimization loop":
1. **Problem Generation**: Multi-source question generation (structural validation, logical inference, runtime scenarios)
2. **Expert Distribution**: Helios engine matches questions to experts by domain tags and quota
3. **Consensus Calculation**: Aggregate expert feedback with configurable thresholds (default 80%)
4. **Ontology Repair**: Validated issues can be synced to Ontology Studio for fixes

## Quick Install

```bash
openclaw plugins install -l ./ontology-optimizer-admin
```

After installation, the plugin is available immediately.

## Core Capabilities

### Entity Management
- **Expert**: Domain experts and admins with single-field daily quota management (`dailyQuota`)
- **Question**: Ontology validation questions from multiple sources
- **Task**: Expert assignments with SLA tracking

### Tools
- `ont_upsert` - Create/update entities with validation
- `ont_get` - Get single entity by ID
- `ont_query` - Query entities with filters
- `ont_task_assign` - Helios distribution engine (auto-match by domain tags)
- `ont_consensus_calculate` - Aggregate expert feedback
- `ont_expert_dashboard` - Expert workload and quota monitoring
- `ont_question_dashboard` - Question status and consensus tracking

### Skills
- `ont-expert-create` - Onboard new domain experts
- `ont-question-create` - Create validation questions
- `ont-task-assign` - Distribute questions to experts
- `ont-task-reply` - Expert feedback submission
- `ont-dashboard-view` - Monitor system status

## Data Model

### Expert
- Domain expertise tags (domainTags)
- Daily quota (`dailyQuota`, auto-reset count at midnight)
- Contact channel (Teams ID, WeChat, email)
- Statistics (totalAssigned, totalCompleted, responseRate, avgResponseTimeHours)

### Question
- Source type (structure | inference | runtime)
- Business domain (e.g., "CRM-Order", "Supply Chain")
- Target consensus threshold (default 80%)
- Status (pending | consensus_reached | closed)
- Final result (correct | error)

### Task
- Question-Expert assignment
- Assignment status (assigned | replied | skipped | expired)
- Feedback value (correct | error | skip)
- Feedback comment (expert reasoning)
- SLA tracking (dueAt, responseTimeHours)

## Consensus Calculation

Formula: `max(correctCount, errorCount) / repliedCount * 100`

- Threshold: 80% (configurable via question.targetConsensus)
- Minimum replies: 3 (configurable via policy/pipelines.json)
- Auto-update question status when consensus reached

## Example Prompts

- "Create an expert: Alice, domain tags Supply Chain and Logistics, Teams ID alice@example.com"
- "Create a question: CRM-Order status transition validation failed, source runtime, high priority"
- "Assign question Q_20260318_143022_a1b2 to 3 experts"
- "Reply to task TASK_20260318_143022_e5f6: correct, looks good"
- "Show expert dashboard for Alice"
- "Show pending questions in CRM-Order domain"

## Local Storage

The plugin automatically creates local files in a writable data directory:
- `state.json` for entity snapshots
- `events.jsonl` for append-only timeline events

## Configuration

Edit `openclaw.json` or use plugin config UI:

```json
{
  "plugins": {
    "entries": {
      "ontology-optimizer-admin": {
        "config": {
          "dataDir": "./ontology-optimizer-data",
          "defaultOrgId": "ontology-team",
          "defaultVisibility": "private"
        }
      }
    }
  }
}
```

## Policy Files

- `policy/entity-rules.json` - Validation rules, defaults, enums
- `policy/pipelines.json` - Status transitions, consensus thresholds

## Development Entry Points

- `index.ts` - Tool implementations
- `types.ts` - TypeScript type definitions
- `skills/*/SKILL.md` - Skill definitions
- `policy/*.json` - Business rules

## Architecture Highlights

- **Helios Distribution**: Auto-match experts by domain tags, quota, and load balancing
- **Daily Quota Reset**: Auto-reset expert.dailyCompleted at midnight (checked on read)
- **Consensus Calculation**: Dynamic calculation (not stored, computed on-demand)
- **Event Sourcing**: Append-only events.jsonl for audit trail
- **Multi-tenant Support**: Logical isolation via owner/orgId/visibility fields

## Roadmap

- [ ] Notification integration (Teams, WeChat, email)
- [ ] Ontology Studio sync automation
- [ ] Advanced analytics (expert performance, question trends)
- [ ] Batch question import
- [ ] Expert recommendation engine
