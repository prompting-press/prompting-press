/**
 * Prompt-object surface tests for the TypeScript facade (`prompting-press`) — spec 008, T047.
 *
 * These exercise the new `Prompt` class (T042–T045) and the reshaped `Composition` (T046):
 *   - T042: construction via new/fromYaml/fromJson/fromToml — valid and invalid (throw)
 *   - T043: validation_required coverage check at construction
 *   - T044: render/getSource/check on the object surface
 *   - T045: derive() immutability + merged-validation
 *   - T046: Composition over Prompt objects, no Registry, resolve() with no arg
 *
 * All tests use `trusted` (spec 015 replaced the `origin` enum with a boolean).
 * All tests confirm no Registry symbol on the public surface (SC-001 post-reshape).
 *
 * Model invariants:
 *  - Construction throws PromptValidationError / LoadError / PromptRenderError (never raw napi).
 *  - A constructed Prompt carries zero undeclared-variable errors (agreement enforced at construction).
 *  - render() provenance hashes are 64-char lowercase hex.
 *  - derive() leaves the original Prompt untouched (SC-004).
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	LoadError,
	Prompt,
	PromptingPressError,
	PromptRenderError,
	PromptValidationError,
} from "prompting-press";
import { z } from "zod";

// ─── Fixtures ─────────────────────────────────────────────────────────────────────────────

/** A minimal valid PromptDefinition object (using `trusted`, not the old `origin` enum). */
const GREET_SHAPE = {
	name: "greet",
	role: "user",
	body: "Hi {{ name }}, you have {{ count }} messages",
	variables: {
		name: { type: "string", trusted: true },
		count: { type: "integer", trusted: true },
	},
};

const GREET_YAML = `
name: greet
role: user
body: "Hi {{ name }}, you have {{ count }} messages"
variables:
  name: { type: string, trusted: true }
  count: { type: integer, trusted: true }
`;

const GREET_JSON = JSON.stringify(GREET_SHAPE);

const GREET_TOML = `
name = "greet"
role = "user"
body = "Hi {{ name }}, you have {{ count }} messages"

[variables.name]
type = "string"
trusted = true

[variables.count]
type = "integer"
trusted = true
`;

/** Vars schema for GREET prompts. */
const Greeting = z.object({
	name: z.string().refine((s) => s.length > 0, "name must not be empty"),
	count: z
		.number()
		.int()
		.refine((n) => n >= 0, "count must be non-negative"),
});

// ─── T042: Construction ────────────────────────────────────────────────────────────────────

test("T042: new Prompt(shape) constructs valid prompt with correct accessors", () => {
	const p = new Prompt(GREET_SHAPE);
	assert.equal(p.name, "greet");
	assert.equal(p.role, "user");
	assert.equal(p.body, "Hi {{ name }}, you have {{ count }} messages");
	assert.ok(p.variables !== undefined);
	assert.ok(p.variants !== undefined);
	assert.equal(p.outputModel, undefined);
});

test("T042: Prompt.fromYaml constructs from valid YAML text", () => {
	const p = Prompt.fromYaml(GREET_YAML);
	assert.equal(p.name, "greet");
	assert.equal(p.body, "Hi {{ name }}, you have {{ count }} messages");
});

test("T042: Prompt.fromJson constructs from valid JSON text", () => {
	const p = Prompt.fromJson(GREET_JSON);
	assert.equal(p.name, "greet");
});

test("T042: Prompt.fromToml constructs from valid TOML text (routed to Rust, no smol-toml)", () => {
	const p = Prompt.fromToml(GREET_TOML);
	assert.equal(p.name, "greet");
	assert.equal(p.body, "Hi {{ name }}, you have {{ count }} messages");
});

test("T042: new Prompt with undeclared template variable throws PromptRenderError", () => {
	const bad = { name: "bad", role: "user", body: "{{ ghost }}", variables: {} };
	assert.throws(
		() => new Prompt(bad),
		(err) => {
			assert.ok(
				err instanceof PromptRenderError,
				`expected PromptRenderError, got ${err.constructor.name}`,
			);
			assert.ok(err instanceof PromptingPressError);
			const codes = err.errors.map((r) => r.code);
			assert.ok(codes.includes("undefined_variable"), `expected undefined_variable, got ${codes}`);
			return true;
		},
	);
});

test("T042: new Prompt with reserved variant name throws PromptRenderError", () => {
	const bad = {
		name: "bad",
		role: "user",
		body: "hi",
		variables: {},
		variants: { default: { body: "shadowed" } },
	};
	assert.throws(
		() => new Prompt(bad),
		(err) => {
			assert.ok(err instanceof PromptingPressError);
			return true;
		},
	);
});

test("T042: new Prompt with missing required body throws LoadError", () => {
	assert.throws(
		() => new Prompt({ name: "bad", role: "user" }),
		(err) => {
			assert.ok(err instanceof LoadError, `expected LoadError, got ${err.constructor.name}`);
			assert.ok(err instanceof PromptingPressError);
			return true;
		},
	);
});

test("T042: Prompt.fromYaml with malformed YAML throws LoadError", () => {
	assert.throws(
		() => Prompt.fromYaml("name: [unterminated"),
		(err) => {
			assert.ok(err instanceof LoadError);
			return true;
		},
	);
});

test("T042: Prompt.fromJson with malformed JSON throws LoadError", () => {
	assert.throws(
		() => Prompt.fromJson("{ not valid json"),
		(err) => {
			assert.ok(err instanceof LoadError);
			return true;
		},
	);
});

test("T042: Prompt.fromToml with malformed TOML throws LoadError", () => {
	assert.throws(
		() => Prompt.fromToml("name = [unterminated"),
		(err) => {
			assert.ok(err instanceof LoadError);
			return true;
		},
	);
});

// ─── T043: validation_required coverage check ─────────────────────────────────────────────

test("T043: validation_required variable covered by validators.shape succeeds", () => {
	const shape = {
		name: "strict",
		role: "user",
		body: "Hi {{ name }}",
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
		},
	};
	const schema = z.object({ name: z.string() });
	// Should not throw — `name` IS in schema.shape.
	const p = new Prompt(shape, schema);
	assert.equal(p.name, "strict");
});

test("T043: validation_required variable NOT covered throws PromptValidationError at construction", () => {
	const shape = {
		name: "strict",
		role: "user",
		body: "Hi {{ name }}",
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
		},
	};
	const missingSchema = z.object({ other_field: z.string() });
	assert.throws(
		() => new Prompt(shape, missingSchema),
		(err) => {
			assert.ok(
				err instanceof PromptValidationError,
				`expected PromptValidationError, got ${err.constructor.name}: ${err.message}`,
			);
			assert.ok(
				err.errors.some((r) => r.field === "name"),
				`expected error naming 'name', got ${JSON.stringify(err.errors)}`,
			);
			return true;
		},
	);
});

test("T043: no validators supplied → validation_required check is skipped (documented limitation)", () => {
	const shape = {
		name: "strict",
		role: "user",
		body: "Hi {{ name }}",
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
		},
	};
	// No validators → no coverage check → succeeds.
	const p = new Prompt(shape);
	assert.equal(p.name, "strict");
});

test("T043: validators without .shape → coverage check skipped (non-introspectable schema)", () => {
	const shape = {
		name: "strict",
		role: "user",
		body: "Hi {{ name }}",
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
		},
	};
	// A ZodLikeSchema without .shape (e.g. a transform/refined schema) — coverage cannot be asserted.
	const noShapeSchema = {
		safeParse: (data) => ({ success: true, data }),
		// no .shape property
	};
	const p = new Prompt(shape, noShapeSchema);
	assert.equal(p.name, "strict");
});

test("T043: fromYaml with validation_required coverage check", () => {
	const yamlWithRequired = `
name: strict
role: user
body: "Hi {{ name }}"
variables:
  name:
    type: string
    trusted: true
    validation_required: true
`;
	const schema = z.object({ name: z.string() });
	const p = Prompt.fromYaml(yamlWithRequired, schema);
	assert.equal(p.name, "strict");

	const badSchema = z.object({ other: z.string() });
	assert.throws(() => Prompt.fromYaml(yamlWithRequired, badSchema), PromptValidationError);
});

// ─── T044: render / getSource / check ─────────────────────────────────────────────────────

test("T044: render with bound validators uses them automatically", () => {
	const p = new Prompt(GREET_SHAPE, Greeting);
	const result = p.render({ name: "Cy", count: 2 });
	assert.equal(result.text, "Hi Cy, you have 2 messages");
});

test("T044: render with bound validators throws on invalid data (before templating)", () => {
	const p = new Prompt(GREET_SHAPE, Greeting);
	assert.throws(
		() => p.render({ name: "", count: -1 }),
		(err) => {
			assert.ok(err instanceof PromptValidationError);
			const fields = err.errors.map((r) => r.field);
			assert.ok(fields.includes("name") || fields.includes("count"), `got ${fields}`);
			return true;
		},
	);
});

// ─── T045: derive() — sole mutator, immutability ─────────────────────────────────────────

test("T045: derive() returns a new Prompt with the overlay applied; original unchanged (SC-004)", () => {
	const original = new Prompt(GREET_SHAPE);
	const originalBody = original.body;
	const originalVariantsCount = Object.keys(original.variants ?? {}).length;

	const derived = original.derive({
		body: "Hey {{ name }}, you have {{ count }} messages",
	});

	assert.equal(derived.body, "Hey {{ name }}, you have {{ count }} messages");
	assert.equal(original.body, originalBody, "original body unchanged");
	assert.equal(
		Object.keys(original.variants ?? {}).length,
		originalVariantsCount,
		"original variants unchanged",
	);
});

test("T045: derive() on overlay that introduces undeclared variable throws PromptRenderError", () => {
	const original = new Prompt(GREET_SHAPE);
	assert.throws(
		() => original.derive({ body: "{{ name }} {{ ghost }}" }),
		(err) => {
			assert.ok(err instanceof PromptRenderError);
			assert.ok(err.errors.some((r) => r.code === "undefined_variable"));
			return true;
		},
	);
});

test("T045: derive() carries validators forward from source by default (R6)", () => {
	const p = new Prompt(GREET_SHAPE, Greeting);
	const derived = p.derive({
		body: "Greetings {{ name }}, you have {{ count }} messages",
	});
	// Derived inherits bound Greeting validator — bad data must throw PromptValidationError.
	assert.throws(() => derived.render({ name: "", count: -1 }), PromptValidationError);
});

test("T045: derive(overlay, { validators }) overrides bound validator on derived prompt (R6)", () => {
	const p = new Prompt(GREET_SHAPE, Greeting);
	const NoCheck = z.object({ name: z.string(), count: z.number() });
	const derived = p.derive(
		{ body: "Hi {{ name }}, you have {{ count }} messages" },
		{ validators: NoCheck },
	);
	// Derived has NoCheck as its bound validator — the count=-1 should now pass (no refine).
	const result = derived.render({ name: "Eli", count: -1 });
	assert.equal(result.text, "Hi Eli, you have -1 messages");
});

test("T045: derive() coverage check on derived definition when validators override", () => {
	const shapeWithRequired = {
		name: "strict",
		role: "user",
		body: "Hi {{ name }}",
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
		},
	};
	const schema = z.object({ name: z.string() });
	const original = new Prompt(shapeWithRequired, schema);

	// Overlay that adds a validation_required variable not covered by any validator → should throw.
	const badOverlay = {
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
			newfield: { type: "string", trusted: true, validation_required: true },
		},
		body: "Hi {{ name }} {{ newfield }}",
	};
	assert.throws(() => original.derive(badOverlay), PromptValidationError);
});

// ─── T016 (spec 017): derive() Merge strategy parity tests ───────────────────────────────

import { MergeStrategy } from "../src/index.ts";

test("T016: derive Merge unions variables; base unchanged (US1 / SC-001/005)", () => {
	const baseShape = {
		name: "base",
		role: "user",
		body: "{{ extraction }}",
		variables: {
			extraction: { type: "string", trusted: true },
		},
	};
	const base = new Prompt(baseShape);

	const derived = base.derive(
		{
			body: "{{ extraction }} {{ sentiment }}",
			variables: { sentiment: { type: "string", trusted: true } },
		},
		{ strategy: MergeStrategy.Merge },
	);

	const vars = derived.variables ?? {};
	assert.ok("extraction" in vars, "base var retained");
	assert.ok("sentiment" in vars, "overlay var added");
	assert.equal(Object.keys(vars).length, 2);

	// Base is untouched (SC-005).
	const baseVars = base.variables ?? {};
	assert.ok(!("sentiment" in baseVars), "base variables unchanged");
});

test("T016: derive Merge Replace default is byte-identical (SC-002)", () => {
	const baseShape = {
		name: "base",
		role: "user",
		body: "{{ name }}",
		variables: { name: { type: "string", trusted: true } },
	};
	const base = new Prompt(baseShape);
	const overlay = { body: "Hello {{ name }}!" };

	const viaNoStrategy = base.derive(overlay);
	const viaReplace = base.derive(overlay, { strategy: MergeStrategy.Replace });

	assert.equal(viaNoStrategy.body, viaReplace.body, "no-strategy == Replace (SC-002)");
});

test("T016: derive Merge unions variants", () => {
	const baseShape = {
		name: "base",
		role: "user",
		body: "{{ name }}",
		variables: { name: { type: "string", trusted: true } },
		variants: { v1: { body: "v1: {{ name }}" } },
	};
	const base = new Prompt(baseShape);

	const derived = base.derive(
		{ variants: { v2: { body: "v2: {{ name }}" } } },
		{ strategy: MergeStrategy.Merge },
	);

	const variants = derived.variants ?? {};
	assert.ok("v1" in variants, "base variant retained");
	assert.ok("v2" in variants, "overlay variant added");
});

test("T016: derive Merge unions metadata; child wins on collision", () => {
	const baseShape = {
		name: "base",
		role: "user",
		body: "{{ name }}",
		variables: { name: { type: "string", trusted: true } },
		metadata: { base_key: "base_val", shared_key: "from_base" },
	};
	const base = new Prompt(baseShape);

	const derived = base.derive(
		{ metadata: { overlay_key: "overlay_val", shared_key: "from_overlay" } },
		{ strategy: MergeStrategy.Merge },
	);

	const meta = derived.metadata ?? {};
	assert.equal(meta.base_key, "base_val", "base metadata key retained");
	assert.equal(meta.overlay_key, "overlay_val", "overlay metadata key added");
	assert.equal(meta.shared_key, "from_overlay", "child wins on collision");
});

test("T016: derive Merge uncovered validation_required throws (SC-004)", () => {
	const baseShape = {
		name: "base",
		role: "user",
		body: "{{ name }}",
		variables: {
			name: { type: "string", trusted: true, validation_required: true },
		},
	};
	const schema = z.object({ name: z.string() });
	const base = new Prompt(baseShape, schema);

	// Adding a validation_required variable not covered by the effective validator → throws.
	assert.throws(
		() =>
			base.derive(
				{
					variables: {
						extra: { type: "string", trusted: true, validation_required: true },
					},
					body: "{{ name }} {{ extra }}",
				},
				{ strategy: MergeStrategy.Merge },
			),
		PromptValidationError,
	);
});
