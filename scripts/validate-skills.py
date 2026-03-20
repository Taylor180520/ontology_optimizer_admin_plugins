#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = ROOT / "skills"

SKILL_RULES = {
    "admin-dashboard-view": {
        "must": ["ont_expert_dashboard", "ont_question_dashboard", "orgId", "dailyQuota"],
        "must_not": [
            "today's expert task completion rate snapshot",
            "softLimitReached",
            "hardLimitReached",
        ],
    },
    "admin-expert-create": {
        "must": [
            "ont_upsert",
            "orgId",
            "defaults to `expert`",
            "dailyQuota",
            "domainTags",
            "email",
            "qa-ontology-20260319",
        ],
        "must_not": ["hardLimit", "softLimit"],
    },
    "admin-expert-query": {
        "must": ["ont_query", "ont_expert_dashboard", "orgId"],
        "must_not": ["historical capability tags"],
    },
    "admin-expert-remind": {
        "must": ["ont_query", "there is no dedicated ontology reminder tool", "draft"],
        "must_not": ["Do not claim notification sent unless event is logged."],
    },
    "admin-expert-update": {
        "must": ["merge_non_null", "ask for confirmation", "pending tasks", "dailyQuota"],
        "must_not": ["hardLimit", "softLimit"],
    },
    "admin-question-query": {
        "must": ["ont_question_dashboard", "effectiveConsensusReached", "orgId"],
        "must_not": ["If question has consensus → suggest syncing to Ontology Studio"],
    },
    "expert-question-query": {
        "must": ["assigned", "replied", "skipped", "expired"],
        "must_not": [],
    },
    "expert-task-reply": {
        "must": [
            'assignmentStatus: "skipped"',
            "effectiveConsensusReached",
            "feedbackComment",
        ],
        "must_not": [
            "Minimum replies: 3",
            "Formula: `max(correctCount, errorCount) / repliedCount * 100`",
            'status != "assigned"',
        ],
    },
}


def frontmatter_ok(text: str) -> tuple[bool, str]:
    if not text.startswith("---\n"):
        return False, "missing frontmatter start"
    parts = text.split("---\n", 2)
    if len(parts) < 3:
        return False, "malformed frontmatter"
    fm = parts[1]
    if "name:" not in fm:
        return False, "missing frontmatter name"
    if "description:" not in fm:
        return False, "missing frontmatter description"
    return True, ""


def main() -> int:
    errors: list[str] = []

    for skill_dir, rules in sorted(SKILL_RULES.items()):
        skill_file = SKILLS_DIR / skill_dir / "SKILL.md"
        if not skill_file.exists():
            errors.append(f"{skill_dir}: missing SKILL.md")
            continue
        text = skill_file.read_text()

        ok, reason = frontmatter_ok(text)
        if not ok:
            errors.append(f"{skill_dir}: {reason}")
            continue

        for needle in rules.get("must", []):
            if needle not in text:
                errors.append(f"{skill_dir}: missing required phrase: {needle}")
        for needle in rules.get("must_not", []):
            if needle in text:
                errors.append(f"{skill_dir}: contains banned stale phrase: {needle}")

    extra = sorted(
        p.parent.name for p in SKILLS_DIR.glob("*/SKILL.md") if p.parent.name not in SKILL_RULES
    )
    if extra:
        errors.append(f"unexpected skill directories not covered by validator: {', '.join(extra)}")

    if errors:
        print("SKILL VALIDATION FAILED")
        for err in errors:
            print(f"- {err}")
        return 1

    print("SKILL VALIDATION OK")
    print(f"Validated {len(SKILL_RULES)} skill files under {SKILLS_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
