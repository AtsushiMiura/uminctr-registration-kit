"""Synthetic checks. Never load the user's local profile."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from docx import Document
from local_profile import check_template, compare, load_profile, profile_entries
from write_umin_docx import annotate, fill


class ProfileTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.source = Path(folder.name) / "test.docx"
        self.settings = self.source.with_suffix(".yaml")
        self.settings.write_text("""
fixed:
  titlej: {cell: [0, 1, 1], label: "一般向け試験名", value: "架空の試験"}
options:
  region:
    cell: [0, 2, 1]
    label: "地域"
    choices: ["日本/Japan"]
    catalog: ["01", "日本/Japan"]
members:
  example_key: {ja: "例示 太郎", en: "Taro Example"}
defaults: {sender: example_key}
comments:
  - {cell: [0, 1, 0], label: "一般向け試験名", text: "架空の注記"}
""", encoding="utf-8")
        self.profile = load_profile(self.settings)

    def test_roundtrip_and_read_only_comparison(self):
        doc = Document()
        table = doc.add_table(rows=3, cols=3)
        table.cell(1, 0).text = "一般向け試験名"
        table.cell(2, 0).text = "地域"
        table.cell(2, 1).text = "□ 日本/Japan"
        for _ in range(22):
            doc.add_table(rows=1, cols=1)
        entries = profile_entries(self.profile, [])
        self.assertEqual(entries[-1]["value"], "Taro Example")
        annotate(doc, self.profile, entries)
        fill(doc, entries[:-2])
        doc.save(self.source)
        self.assertEqual([c.text for c in Document(self.source).comments], ["架空の注記"])
        self.assertEqual(compare(self.profile, self.source), [])
        with self.assertRaises(ValueError):
            check_template(self.profile, self.source)
        table.cell(1, 1).text = "変更後"
        table.cell(2, 1).text = "□ 日本/Japan"
        doc.save(self.source)
        before = self.source.read_bytes()
        output = subprocess.check_output([
            sys.executable, Path(__file__).with_name("local_profile.py"),
            "--profile", self.settings, "--compare", self.source,
        ])
        self.assertEqual(self.source.read_bytes(), before)
        self.assertEqual(json.loads(output)["review"], ["titlej", "region"])
        self.assertNotIn(b"example_key", output)

    def test_conflicts(self):
        for cell in ([0, 1, 1], [0, 2, 2]):
            with self.assertRaises(ValueError):
                profile_entries(self.profile, [{"cell": cell}])
        self.profile["options"]["region"]["catalog"][0] = "invalid"
        with self.assertRaises(ValueError):
            profile_entries(self.profile, [])


if __name__ == "__main__":
    unittest.main()
