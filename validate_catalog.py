"""Validate user-authored catalog metadata without executing any code."""
import json
from pathlib import Path
root = Path(__file__).resolve().parent
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
questions = catalog["questions"]
ids = [q["id"] for q in questions]
assert len(ids) == len(set(ids)), "duplicate question id"
categories = {c["id"] for c in catalog["categories"]}
rounds = {r["id"] for r in catalog["rounds"]}
for q in questions:
    assert q["id"] and q["prompt"] and q["title"], "fill question text and id"
    assert q["round"] in rounds and q["category"] in categories
    assert isinstance(q["round"], int) and isinstance(q["number"], int)
    for name in q["files"]:
        assert isinstance(name, str) and name not in (".", "..") and "/" not in name and "\\" not in name
        assert (root / "data" / str(q["round"]) / name).is_file(), name
    for dep in q.get("setup_ids", []):
        assert dep in ids and dep != q["id"], "invalid prerequisite"
    assert not catalog.get("examGrading"), "automatic grading is not part of the starter"
print(f"OK: {len(questions)} questions")
