# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Installed-wheel smoke: derive(..., strategy=MergeStrategy.MERGE) marshals variables and metadata.

Replace semantics and the rest of Merge are covered by the core unit tests and the conformance
fixture.
"""

from __future__ import annotations

from pydantic import BaseModel

from prompting_press import MergeStrategy, Prompt

BASE_DEF = {
    "name": "analyst",
    "role": "user",
    "body": "{{ extraction }}",
    "variables": {
        "extraction": {"type": "string", "trusted": True},
    },
}

NAMED_DEF = {
    "name": "simple",
    "role": "user",
    "body": "Hi {{ name }}",
    "variables": {"name": {"type": "string", "trusted": True}},
}


class Named(BaseModel):
    name: str


class ExtVars(BaseModel):
    extraction: str


class MergedVars(BaseModel):
    extraction: str
    sentiment: str


# ─── MERGE — unions variables ─────────────────────────────────────────────────


def test_derive_merge_unions_variables() -> None:
    base = Prompt(BASE_DEF)
    derived = base.derive(
        {
            "body": "{{ extraction }} | {{ sentiment }}",
            "variables": {"sentiment": {"type": "string", "trusted": True}},
        },
        strategy=MergeStrategy.MERGE,
    )
    keys = set(derived.variables.keys())
    assert "extraction" in keys
    assert "sentiment" in keys
    assert len(keys) == 2


def test_derive_merge_unions_metadata_child_wins_on_collision() -> None:
    base = Prompt(
        {
            "name": "base",
            "role": "user",
            "body": "{{ name }}",
            "variables": {"name": {"type": "string", "trusted": True}},
            "metadata": {"base_key": "base_val", "shared": "from_base"},
        }
    )
    derived = base.derive(
        {"metadata": {"overlay_key": "overlay_val", "shared": "from_overlay"}},
        strategy=MergeStrategy.MERGE,
    )
    meta = derived.metadata
    assert meta.get("base_key") == "base_val"
    assert meta.get("overlay_key") == "overlay_val"
    assert meta.get("shared") == "from_overlay"
