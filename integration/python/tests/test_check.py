# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Installed-wheel smoke: prompt.check() passes a clean prompt and flags an untrusted variable.

The rest of check() (guard satisfaction, read-only findings, purity) is covered by
packages/python/tests/test_check.py.
"""

from __future__ import annotations

from prompting_press import CheckReport, Prompt

KIND_UNTRUSTED = "untrusted_without_guard"


def _kinds(report: CheckReport) -> list[str]:
    return [f.kind for f in report.findings]


# ─── clean prompt passes ─────────────────────────────────────────────────────


def test_clean_prompt_passes_with_empty_report() -> None:
    p = Prompt(
        {
            "name": "greet",
            "role": "user",
            "body": "Hi {{ name }}",
            "variables": {"name": {"type": "string", "trusted": True}},
        }
    )
    report = p.check()
    assert isinstance(report, CheckReport)
    assert report.passed() is True
    assert report.is_empty() is True
    assert len(report) == 0
    assert not bool(report)


# ─── untrusted_without_guard finding ─────────────────────────────────────────


def test_untrusted_variable_without_guard_flagged() -> None:
    p = Prompt(
        {
            "name": "search",
            "role": "user",
            "body": "Query: {{ q }}",
            "variables": {"q": {"type": "string", "trusted": False}},
        }
    )
    report = p.check()
    assert not report.passed()
    assert _kinds(report) == [KIND_UNTRUSTED]
    finding = report.findings[0]
    assert finding.kind == KIND_UNTRUSTED
    assert finding.prompt == "search"
    assert finding.variant is None  # prompt-level finding
    assert "q" in finding.detail
