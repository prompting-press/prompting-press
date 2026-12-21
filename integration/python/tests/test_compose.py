# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Installed-wheel smoke: Composition resolves in order with roles; invalid vars store nothing.

The rest of Composition (from_messages, variants, empty, no .chain()) is covered by
packages/python/tests/test_compose.py.
"""

from __future__ import annotations

import pytest
from pydantic import BaseModel, field_validator

from prompting_press import (
    Composition,
    Message,
    Prompt,
    PromptValidationError,
)


class Named(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def _non_empty(cls, v: str) -> str:
        if not v:
            raise ValueError("name must be non-empty")
        return v


class Empty(BaseModel):
    pass


SYS_PROMPT = Prompt(
    {"name": "sys", "role": "system", "body": "You are helpful.", "variables": {}}
)

GREET_PROMPT = Prompt(
    {
        "name": "greet",
        "role": "user",
        "body": "Hi {{ name }}",
        "variables": {"name": {"type": "string", "trusted": True}},
    }
)

FAREWELL_PROMPT = Prompt(
    {
        "name": "farewell",
        "role": "user",
        "body": "Bye {{ name }}",
        "variables": {"name": {"type": "string", "trusted": True}},
    }
)

VARIANT_PROMPT = Prompt(
    {
        "name": "salute",
        "role": "user",
        "body": "Hi {{ name }}",
        "variants": {"formal": {"body": "Good day, {{ name }}"}},
        "variables": {"name": {"type": "string", "trusted": True}},
    }
)


# ─── append path ──────────────────────────────────────────────────────────────


def test_append_resolves_in_order_with_correct_roles() -> None:
    comp = Composition()
    assert comp.append(SYS_PROMPT, Empty()) is None  # non-fluent
    assert comp.append(GREET_PROMPT, Named(name="Ada")) is None
    assert len(comp) == 2
    messages = comp.resolve()
    assert [type(m) for m in messages] == [Message, Message]
    assert messages[0].role == "system"
    assert messages[0].text == "You are helpful."
    assert messages[1].role == "user"
    assert messages[1].text == "Hi Ada"


# ─── invalid entry stores nothing ────────────────────────────────────────────


def test_invalid_vars_at_append_raises_and_stores_nothing() -> None:
    comp = Composition()
    comp.append(GREET_PROMPT, Named(name="ok"))
    assert len(comp) == 1
    with pytest.raises(PromptValidationError):
        comp.append(GREET_PROMPT, Named.model_construct(name=""))
    assert len(comp) == 1
    assert comp.resolve()[0].text == "Hi ok"
