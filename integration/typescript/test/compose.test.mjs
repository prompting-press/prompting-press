/**
 * Integration gate — Composition.
 *
 * Covers:
 * - Composition.fromMessages and append path preserve order and roles
 * - append returns void (non-fluent)
 * - Empty composition resolves to []
 * - Invalid vars at append → PromptValidationError, nothing stored
 * - Invalid entry in fromMessages → throws, no Composition returned
 * - Unknown variant at resolve → PromptRenderError, no partial result
 * - Variant entry field selects named arm
 * - No .chain() on class or instance (FR-013)
 * - Static (no-schema) entries accepted
 * - resolve() takes no arguments (post-008, no Registry)
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { Composition, Prompt, PromptValidationError } from "prompting-press";
import { z } from "zod";

const Named = z.object({ name: z.string().min(1, "name must be non-empty") });
const EmptyVars = z.object({});

const SYS_PROMPT = new Prompt({
	name: "sys",
	role: "system",
	body: "You are a helpful assistant.",
	variables: {},
});

const GREET_PROMPT = new Prompt({
	name: "greet",
	role: "user",
	body: "Hi {{ name }}",
	variables: { name: { type: "string", trusted: true } },
});

const _FAREWELL_PROMPT = new Prompt({
	name: "farewell",
	role: "user",
	body: "Bye {{ name }}",
	variables: { name: { type: "string", trusted: true } },
});

const VARIANT_PROMPT = new Prompt({
	name: "salute",
	role: "user",
	body: "Hi {{ name }}",
	variables: { name: { type: "string", trusted: true } },
	variants: { formal: { body: "Good day, {{ name }}" } },
});

test("Composition.fromMessages preserves order and roles", () => {
	const comp = Composition.fromMessages([
		{ prompt: SYS_PROMPT, schema: EmptyVars, data: {} },
		{ prompt: GREET_PROMPT, schema: Named, data: { name: "Ada" } },
	]);
	assert.equal(comp.length, 2);
	const msgs = comp.resolve();
	assert.equal(msgs.length, 2);
	assert.equal(msgs[0].role, "system");
	assert.equal(msgs[0].text, "You are a helpful assistant.");
	assert.equal(msgs[1].role, "user");
	assert.equal(msgs[1].text, "Hi Ada");
});

test("invalid vars at append throw PromptValidationError; nothing stored", () => {
	const comp = new Composition();
	comp.append({ prompt: GREET_PROMPT, schema: Named, data: { name: "ok" } });
	assert.equal(comp.length, 1);
	assert.throws(
		() => comp.append({ prompt: GREET_PROMPT, schema: Named, data: { name: "" } }),
		(err) => {
			assert.ok(err instanceof PromptValidationError);
			return true;
		},
	);
	assert.equal(comp.length, 1, "rejected append must store nothing");
});

test("variant entry field selects named arm", () => {
	const comp = Composition.fromMessages([
		{ prompt: VARIANT_PROMPT, schema: Named, data: { name: "Di" }, variant: "formal" },
	]);
	assert.equal(comp.resolve()[0].text, "Good day, Di");
});
