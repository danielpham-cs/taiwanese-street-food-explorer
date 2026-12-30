"""explorer/.env: the Claude API key stays out of git and reaches the Anthropic client.

Run from the repository root:
    dataset/.venv/bin/python -m unittest explorer.test_env
"""
import os
import pathlib
import subprocess
import tempfile
import unittest
from unittest import mock

from .env import load_env

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Env(unittest.TestCase):
    def read(self, text: str, environ: dict | None = None) -> tuple[list[str], dict]:
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ, environ or {}, clear=True):
            path = pathlib.Path(folder) / ".env"
            path.write_bytes(text.encode("utf-8-sig"))  # as Notepad saves it, with a byte order mark
            return load_env(path), dict(os.environ)

    def test_a_key_reaches_the_environment(self):
        names, environ = self.read('# the key\nANTHROPIC_API_KEY = "sk-ant-test"\n')
        self.assertEqual(names, ["ANTHROPIC_API_KEY"])
        self.assertEqual(environ["ANTHROPIC_API_KEY"], "sk-ant-test")

    def test_the_template_as_it_is_sets_nothing(self):
        names, environ = self.read((ROOT / "explorer/.env.example").read_text(encoding="utf-8"))
        self.assertEqual(names, [])
        self.assertNotIn("ANTHROPIC_API_KEY", environ)

    def test_the_environment_wins(self):
        names, environ = self.read("ANTHROPIC_API_KEY=from-file\n", {"ANTHROPIC_API_KEY": "from-shell"})
        self.assertEqual((names, environ["ANTHROPIC_API_KEY"]), ([], "from-shell"))

    def test_no_file(self):
        self.assertEqual(load_env(pathlib.Path(tempfile.gettempdir()) / "no-such-folder/.env"), [])

    def test_git_leaves_the_key_out(self):
        ignored = subprocess.run(["git", "check-ignore", "-q", "explorer/.env"], cwd=ROOT).returncode == 0
        template = subprocess.run(["git", "check-ignore", "-q", "explorer/.env.example"], cwd=ROOT).returncode == 0
        self.assertTrue(ignored and not template)


if __name__ == "__main__":
    unittest.main()
