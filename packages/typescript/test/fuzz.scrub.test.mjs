/**
 * SEC-004 secret-scrub verification — spec 009, T015.
 *
 * Adversarially verifies that the Zod mapper (validateOrThrow in index.ts) copies ONLY
 * `issue.message` + `issue.path` — never the rejected value — so a secret-shaped string
 * that triggers a parse or render error does NOT appear in:
 *   • err.message
 *   • any row of err.errors ({field, code, message})
 *   • err.stack
 *
 * The spec (FR-007, SC-003) requires this to hold across all error paths.
 *
 * fast-check 4.8.0 (dev-only, FR-009). Fixed seed + bounded numRuns (FR-004).
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import fc from "fast-check";

import { Prompt, PromptingPressError } from "prompting-press";

// ── constants ─────────────────────────────────────────────────────────────────────────────

const SEED = 0x5ec00004; // fixed so failures replay (FR-004)
const NUM_RUNS = 60;

// ── helpers ───────────────────────────────────────────────────────────────────────────────

/**
 * Assert that `secret` does not appear anywhere in the PromptingPressError:
 * - err.message
 * - each row's field, code, message
 * - err.stack
 *
 * This is SC-003: the secret substring must appear in ZERO of those locations.
 */
function assertSecretAbsent(err, secret) {
	assert.ok(err instanceof PromptingPressError, `expected PromptingPressError, got ${err}`);

	assert.ok(!err.message.includes(secret), `Secret leaked into err.message: ${err.message}`);

	if (err.stack) {
		assert.ok(!err.stack.includes(secret), `Secret leaked into err.stack`);
	}

	assert.ok(Array.isArray(err.errors), "err.errors must be an array");
	for (const row of err.errors) {
		assert.ok(!row.field.includes(secret), `Secret leaked into row.field: ${row.field}`);
		assert.ok(!row.message.includes(secret), `Secret leaked into row.message: ${row.message}`);
		// row.code is a closed vocabulary string — still check it
		assert.ok(!row.code.includes(secret), `Secret leaked into row.code: ${row.code}`);
	}
}

// ── T015-C: construction / load error path (fromYaml) does not leak secrets ────────────────

test("T015-C: secret embedded in malformed YAML does not appear in LoadError", () => {
	// Embed a secret inside malformed YAML so the parse fails.
	const secretArb = fc.string({ minLength: 8, maxLength: 40 }).map((suffix) => `sk-LIVE-${suffix}`);

	fc.assert(
		fc.property(secretArb, (secret) => {
			// Malformed YAML: the secret is the value of an unterminated sequence.
			const malformedYaml = `name: [${secret}`;
			let threw = false;
			try {
				Prompt.fromYaml(malformedYaml);
			} catch (err) {
				threw = true;
				assertSecretAbsent(err, secret);
				assert.ok(
					err instanceof PromptingPressError,
					`expected PromptingPressError, got ${err.constructor.name}`,
				);
			}
			assert.ok(threw, "Malformed YAML must throw");
		}),
		{ numRuns: NUM_RUNS, seed: SEED },
	);
});
