import test from "node:test";
import assert from "node:assert/strict";
import { evaluateExpression, CalculatorError } from "../../src/lib/ai/tools/calculator.ts";

test("arithmetic precedence and parentheses", () => {
  assert.equal(evaluateExpression("2+3*4").result, 14);
  assert.equal(evaluateExpression("(2+3)*4").result, 20);
  assert.equal(evaluateExpression("10 - 2 - 3").result, 5);
  assert.equal(evaluateExpression("2^10").result, 1024);
  assert.equal(evaluateExpression("-5 + 3").result, -2);
});

test("division, modulo and division-by-zero guard", () => {
  assert.equal(evaluateExpression("7/2").result, 3.5);
  assert.equal(evaluateExpression("7%3").result, 1);
  assert.throws(() => evaluateExpression("1/0"), CalculatorError);
});

test("functions and constants", () => {
  assert.equal(evaluateExpression("sqrt(144)").result, 12);
  assert.equal(evaluateExpression("max(3, 9, 2)").result, 9);
  assert.equal(evaluateExpression("round(2.567)").result, 3);
  assert.ok(Math.abs(evaluateExpression("sin(pi/2)").result - 1) < 1e-12);
  assert.ok(Math.abs(evaluateExpression("2pi").result - Math.PI * 2) < 1e-12);
});

test("percent, factorial and implicit multiplication", () => {
  assert.ok(Math.abs(evaluateExpression("50%").result - 0.5) < 1e-12);
  assert.equal(evaluateExpression("5!").result, 120);
  assert.equal(evaluateExpression("2(3+4)").result, 14);
});

test("rejects unsupported syntax instead of evaluating it", () => {
  assert.throws(() => evaluateExpression(""), CalculatorError);
  assert.throws(() => evaluateExpression("2 +"), CalculatorError);
  assert.throws(() => evaluateExpression("(1+2"), CalculatorError);
  assert.throws(() => evaluateExpression("foo(3)"), CalculatorError);
  assert.throws(() => evaluateExpression("x = 5"), CalculatorError);
});

test("is not a JavaScript evaluator (no code execution)", () => {
  // These would run if the tool used eval/Function; they must be rejected.
  for (const attempt of [
    "process.exit(1)",
    "require('fs')",
    "globalThis.constructor",
    "this.constructor",
    "[].constructor.constructor('return 1')()",
    "import('fs')",
  ]) {
    assert.throws(() => evaluateExpression(attempt), CalculatorError, `expected rejection of: ${attempt}`);
  }
});

test("rejects absurdly long expressions", () => {
  assert.throws(() => evaluateExpression("1+".repeat(400) + "1"), CalculatorError);
});

test("formatted output is locale friendly", () => {
  assert.equal(evaluateExpression("1000000*2").formatted, "2,000,000");
});
