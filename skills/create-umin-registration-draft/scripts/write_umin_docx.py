"""Fill an unused UMIN template. Coordinates match extract_umin_docx.py."""
import argparse
import json
from pathlib import Path
import subprocess

from local_profile import DEFAULT_PROFILE, annotate, check_template, load_profile, profile_entries

from docx import Document
from docx.table import _Cell


def compact(text):
    return "".join(text.split())


def replace_text(paragraph, text):
    runs = paragraph.runs
    if not runs:
        paragraph.add_run(text)
        return
    runs[0].text = text
    for run in runs[1:]:
        run.clear()


def mark(cell, choices):
    remaining = {compact(choice) for choice in choices}
    if not remaining or "" in remaining or len(remaining) != len(choices):
        raise ValueError("Missing or duplicate option")
    for p in cell.paragraphs:
        if p.text.count("□") > 1:
            labels = [s.strip() for s in p.text.split("□") if s.strip()]
            if any(compact(s) in remaining for s in labels):
                lines = []
                for s in labels:
                    lines.append(("■ " if compact(s) in remaining else "□ ") + s)
                    remaining.discard(compact(s))
                replace_text(p, "\n".join(lines))
            continue
        label = p.text.strip().removeprefix("□").strip()
        if compact(label) not in remaining:
            continue
        remaining.remove(compact(label))
        # Some checkboxes are Word list markers, others are literal characters.
        for num in p._p.xpath("./w:pPr/w:numPr"):
            num.getparent().remove(num)
        replace_text(p, "■ " + label)
    if remaining:
        raise ValueError("Expected one matching paragraph per option")


def fill(document, entries):
    seen = set()
    for item in entries:
        t, r, c = item["cell"]
        if (t, r, c) in seen or min(t, r) < 0 or c < 1:
            raise ValueError("Invalid or duplicate cell")
        seen.add((t, r, c))
        table = document.tables[t]
        # row.cells repeats merged cells. Use the physical cells just like the reader.
        cells = [_Cell(tc, table) for tc in table.rows[r]._tr.tc_lst]
        if not item["label"].strip() or not compact(cells[0].text).startswith(compact(item["label"])):
            raise ValueError(f"Check row label at {t}/{r}")
        cell = cells[c]
        item["bilingual"] = len(cells) == 3
        if "choices" in item:
            if "value" in item:
                raise ValueError("Choose either choices or value")
            mark(cell, item["choices"])
            continue
        value = item["value"]
        if not value.strip() or "\r" in value:
            raise ValueError("Omit blank fields and use LF line breaks")
        old = compact(cell.text)
        if old and not ((t, r) in ((7, 1), (7, 2)) and old.startswith("歳/years-old")
                        or (t, r) == (7, 6) and old == "例"
                        or old == "年月日"):
            raise ValueError(f"Refusing to replace existing text at {t}/{r}/{c}")
        first, *rest = cell.paragraphs
        for p in rest:
            p._p.getparent().remove(p._p)
        replace_text(first, value + ("例" if old == "例" else ""))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("template", "entries", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--profile", type=Path, nargs="?", const=DEFAULT_PROFILE)
    parser.add_argument("--inquiry")
    parser.add_argument("--sender")
    args = parser.parse_args()
    if (args.inquiry or args.sender) and not args.profile:
        parser.error("Name selection requires --profile")
    document = Document(args.template)
    entries = json.loads(args.entries.read_text(encoding="utf-8"))
    checked = entries
    if args.profile:
        profile = load_profile(args.profile)
        check_template(profile, args.template)
        entries = profile_entries(profile, entries, args.inquiry, args.sender)
        annotate(document, profile, entries)
        checked = [e for e in entries if e.get("field") not in profile["options"]]
    fill(document, entries)
    subprocess.run(["node", Path(__file__).with_name("check.mjs")],
                   input=json.dumps(checked), text=True, check=True)
    with args.output.open("xb") as stream:
        document.save(stream)


if __name__ == "__main__":
    main()
