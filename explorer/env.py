"""Settings from explorer/.env, a file git leaves out (.gitignore), such as the Claude API key: copy explorer/.env.example.

Python's own os.environ is used, so the Anthropic client finds ANTHROPIC_API_KEY there as if it had been set in the
shell. A value already in the environment wins over the file.
"""
from __future__ import annotations

import os
import pathlib


def load_env(path: pathlib.Path) -> list[str]:
    """KEY=value lines of a local file into the environment, where not set there already; # starts a comment, and a
    line without a value is skipped. The names it set, never the values."""
    if not path.exists():
        return []
    done = []
    for line in path.read_text(encoding="utf-8-sig").splitlines():  # -sig: Notepad may save a byte order mark
        key, sep, value = line.strip().partition("=")
        key, value = key.strip(), value.strip().strip("\"'")
        if sep and key and value and not key.startswith("#") and key not in os.environ:
            os.environ[key] = value
            done.append(key)
    return done
