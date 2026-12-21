"""Local Word defaults. Do not log profile values or copy them into the skill."""
import argparse
import json
import sys
from pathlib import Path

FILL = Path(__file__).resolve().parents[2] / "fill-umin-registration-draft"
DEFAULT_PROFILE = Path.home() / ".config/umin-ctr/profile.yaml"


def load_profile(path):
    import yaml

    try:
        with path.open(encoding="utf-8") as stream:
            config = yaml.safe_load(stream)
    except yaml.YAMLError:
        raise ValueError("Invalid local YAML. Check indentation and quoting.") from None
    if not isinstance(config, dict) or not config:
        raise ValueError("Expected a nonempty profile mapping")
    for key in ("fixed", "options", "members", "defaults", "option_catalog", "option_rows"):
        config.setdefault(key, {})
    config.setdefault("comments", [])
    return config


# Legacy Word labels sometimes differ in their English spelling.
def japanese(label):
    title = "".join(label.split()).split("/")[0].removesuffix("-Notselected").strip("()")
    return {"ある": "はい", "なし": "いいえ"}.get(title, title)


def profile_entries(profile, entries, inquiry=None, sender=None):
    fixed = profile["fixed"]
    options = profile["options"]
    if set(fixed) & set(options):
        raise ValueError("Duplicate fixed field")
    fields = set(fixed) | set(options)
    locked = {tuple(v["cell"]) for v in fixed.values()}
    rows = {tuple(v["cell"][:2]) for v in options.values()}
    for item in entries:
        cell = tuple(item["cell"])
        names = {item.get("field"), *(part.get("field") for part in item.get("parts", []))}
        if cell in locked or cell[:2] in rows or names & fields:
            raise ValueError(f"Local fixed field conflict at {cell}")

    result = list(entries)
    for field, item in fixed.items():
        result.append(dict(item, field=field))
    catalog = FILL / "references/form-catalog.json"
    forms = json.loads(catalog.read_text(encoding="utf-8"))["forms"]
    definitions = {f["name"]: f for form in forms.values() for f in form["fields"]}
    for field, labels in profile["option_catalog"].items():
        if labels != definitions[field].get("options"):
            raise ValueError(f"Local catalog needs review for {field}")
    for field, item in options.items():
        # Keep the Word wording, including explicit 'not selected' markers.
        if (item["catalog"] not in definitions[field]["options"]
                or len(item["choices"]) != 1
                or item["cell"][:2] != profile["option_rows"].get(field, item["cell"][:2])):
            raise ValueError(f"Check local catalog entry for {field}")
        if japanese(item["choices"][0]) != japanese(item["catalog"][1]):
            raise ValueError(f"Local selection differs from catalog for {field}")
        result.append(dict(item, field=field))

    for role, key, table, label, prefix in (
        ("inquiry", inquiry, 9, "担当者名", "w_name"),
        ("sender", sender, 10, "送信者名", "s_name"),
    ):
        if any(e["cell"][:2] == [table, 1] for e in entries):
            if key:
                raise ValueError(f"Duplicate name for {role}")
            continue
        key = key or profile["defaults"].get(role)
        if not key:
            continue
        member = profile["members"].get(key)
        if not member or not all(member.get(lang) for lang in ("ja", "en")):
            raise ValueError(f"Check member and both name spellings for {role}")
        for col, lang in enumerate(("ja", "en"), 1):
            result.append(dict(cell=[table, 1, col], label=label,
                               field=prefix + ("j" if col == 1 else ""), value=member[lang]))
    return result


def annotate(document, profile, entries):
    if document.comments:
        raise ValueError("Use a blank template without existing comments")
    for item in profile.get("placeholders", []):
        if any(e["cell"] == item["cell"] for e in entries):
            continue
        t, r, c = item["cell"]
        cell = document.tables[t].cell(r, c)
        if cell.text != item["original"]:
            raise ValueError("Check local placeholder against template")
        lines = item["text"].split("\n")
        if len(lines) != len(cell.paragraphs):
            raise ValueError("Check local placeholder line count")
        for p, line in zip(cell.paragraphs, lines):
            p.text = line
    if note := profile.get("note"):
        [anchor] = [p for p in document.paragraphs if p.text == note["before"]]
        anchor.insert_paragraph_before(note["text"])
    author = (profile.get("comment_author") or "").strip()
    for comment in profile["comments"]:
        t, r, c = comment["cell"]
        cell = document.tables[t].cell(r, c)
        if not "".join(cell.text.split()).startswith("".join(comment["label"].split())):
            raise ValueError(f"Check comment anchor at {t}/{r}/{c}")
        runs = [run for p in cell.paragraphs for run in p.runs if run.text.strip()]
        document.add_comment(runs, text=comment["text"], author=author, initials="")


def read_tables(source):
    sys.path.insert(0, str(FILL / "scripts"))
    from extract_umin_docx import extract

    data = extract(source)
    tables = [b["rows"] for b in data["blocks"] if b["type"] == "table"]
    if len(tables) != 23 or any(data["revision_count"].values()):
        raise ValueError("Review template structure or tracked changes in Word")
    return tables


def compare(profile, source):
    """Report field IDs only. Never merge or save a client's Word document."""
    tables = read_tables(source)
    review = []
    for field, item in {**profile["fixed"], **profile["options"]}.items():
        t, r, c = item["cell"]
        cells = tables[t][r]["cells"]
        if not "".join(cells[0]["text"].split()).startswith("".join(item["label"].split())):
            raise ValueError(f"Check source layout for {field}")
        if field in profile["fixed"]:
            value = cells[c]["text"].strip()
            if value != item["value"].strip():
                review.append(field)
            continue
        paragraphs = [p for cell in cells[1:] for p in cell["paragraphs"]]
        selected = [p["rendered"].strip() for p in paragraphs
                    if any(m in p["rendered"] for m in "■☑☒✓✔●")]
        expected = "■" + "".join(item["choices"][0].split())
        if (any(p.get("highlights") for p in paragraphs)
                or ["".join(v.split()).replace("■□", "■") for v in selected] != [expected]):
            review.append(field)
    return review


def check_template(profile, source):
    tables = read_tables(source)
    rows = {k: v["cell"][:2] for k, v in profile["options"].items()}
    rows.update(profile["option_rows"])
    for field, (t, r) in rows.items():
        for cell in tables[t][r]["cells"][1:]:
            if any(m in cell["text"] for m in "■☑☒✓✔●") or any(
                    p.get("highlights") for p in cell["paragraphs"]):
                raise ValueError(f"Preselected template option at {field}. Use a clean copy.")


if __name__ == "__main__":
    # The agent needs field identifiers, never names, addresses or comment text.
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", type=Path, default=DEFAULT_PROFILE)
    parser.add_argument("--compare", type=Path)
    args = parser.parse_args()
    config = load_profile(args.profile)
    print(json.dumps({
        "review": compare(config, args.compare) if args.compare else [],
        "fixed": list(config["fixed"]),
        "options": {k: v["catalog"][0] for k, v in config["options"].items()},
        "member_count": len(config["members"]),
        "default_roles": [k for k in ("inquiry", "sender") if config["defaults"].get(k)],
        "comment_cells": [v["cell"] for v in config["comments"]],
    }))
