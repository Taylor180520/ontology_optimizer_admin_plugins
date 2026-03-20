#!/usr/bin/env python3
from __future__ import annotations

import sys
from pathlib import Path

OPENCLAW_SKILL_CREATOR_SCRIPTS = Path(
    "/Users/keyuefen/.npm-global/lib/node_modules/openclaw/skills/skill-creator/scripts"
)
if str(OPENCLAW_SKILL_CREATOR_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(OPENCLAW_SKILL_CREATOR_SCRIPTS))

from package_skill import package_skill  # type: ignore
from quick_validate import validate_skill  # type: ignore

ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = ROOT / "skills"
DEFAULT_OUTPUT_DIR = ROOT / "dist" / "skills"


def main() -> int:
    output_dir = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_OUTPUT_DIR
    output_dir.mkdir(parents=True, exist_ok=True)

    skill_dirs = sorted(p for p in SKILLS_DIR.iterdir() if p.is_dir() and (p / "SKILL.md").exists())
    if not skill_dirs:
        print(f"No skill folders found under {SKILLS_DIR}")
        return 1

    print(f"Packaging {len(skill_dirs)} skills to {output_dir}\n")
    failures = []

    for skill_dir in skill_dirs:
        ok, message = validate_skill(skill_dir)
        if not ok:
            failures.append((skill_dir.name, f"validation failed: {message}"))
            print(f"[FAIL] {skill_dir.name}: {message}")
            continue

        result = package_skill(skill_dir, output_dir)
        if result is None:
            failures.append((skill_dir.name, "packaging failed"))
        else:
            print(f"[OK] {skill_dir.name} -> {result}")
        print()

    if failures:
        print("Packaging finished with failures:")
        for name, reason in failures:
            print(f"- {name}: {reason}")
        return 1

    print("All skills packaged successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
