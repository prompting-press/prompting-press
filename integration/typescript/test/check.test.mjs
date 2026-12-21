/**
 * Integration gate — prompt.check() and CheckReport.
 *
 * Covers:
 * - Trusted-only prompt → report.passed() true, findings []
 * - Untrusted variable without guard → untrusted_without_guard finding
 * - Finding fields: prompt, kind, detail (detail mentions the variable name)
 * - Guard configured in metadata → report.passed() true
 * - check() is pure: calling twice returns same result
 * - report.passed() and report.isEmpty() are consistent
 * - report.findings is an array of Finding objects with stable fields
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { Prompt } from "prompting-press";

const KIND_UNTRUSTED = "untrusted_without_guard";

test("trusted-only prompt passes with empty findings", () => {
	const p = new Prompt({
		name: "greet",
		role: "user",
		body: "Hi {{ name }}",
		variables: { name: { type: "string", trusted: true } },
	});
	const report = p.check();
	assert.ok(report.passed(), "trusted-only prompt must pass");
	assert.ok(report.isEmpty(), "no findings → isEmpty()");
	assert.deepEqual(report.findings, []);
});

test("untrusted variable without guard produces untrusted_without_guard finding", () => {
	const p = new Prompt({
		name: "ask",
		role: "user",
		body: "{{ topic }}",
		variables: { topic: { type: "string", trusted: false } },
	});
	const report = p.check();
	assert.ok(!report.passed(), "unguarded untrusted var must fail");
	const kinds = report.findings.map((f) => f.kind);
	assert.ok(kinds.includes(KIND_UNTRUSTED), `expected ${KIND_UNTRUSTED}, got ${kinds}`);
});
