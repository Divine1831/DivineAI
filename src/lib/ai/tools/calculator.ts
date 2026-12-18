/**
 * Deterministic expression evaluator — no `eval`, no `Function`, no sandbox escape.
 * Supports + - * / % ^, unary minus, parentheses, constants and math functions.
 */

type Token = { type: "number" | "op" | "ident" | "lparen" | "rparen" | "comma"; value: string };

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  log: Math.log10,
  log2: Math.log2,
  ln: Math.log,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  hypot: Math.hypot,
  sign: Math.sign,
  trunc: Math.trunc,
};

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const src = input.replace(/\s+/g, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
  while (i < src.length) {
    const char = src[i];
    if (/[0-9.]/.test(char)) {
      let value = "";
      while (i < src.length && /[0-9._]/.test(src[i])) {
        if (src[i] !== "_") value += src[i];
        i += 1;
      }
      if (src[i] === "e" || src[i] === "E") {
        const exponent = src.slice(i, i + 3);
        if (/^e[+-]?\d/i.test(exponent)) {
          value += exponent;
          i += exponent.length;
        }
      }
      tokens.push({ type: "number", value });
      continue;
    }
    if (/[a-zA-Z]/.test(char)) {
      let value = "";
      while (i < src.length && /[a-zA-Z0-9]/.test(src[i])) {
        value += src[i];
        i += 1;
      }
      tokens.push({ type: "ident", value });
      continue;
    }
    if ("+-*/%^!".includes(char)) {
      tokens.push({ type: "op", value: char });
      i += 1;
      continue;
    }
    if (char === "(") {
      tokens.push({ type: "lparen", value: char });
      i += 1;
      continue;
    }
    if (char === ")") {
      tokens.push({ type: "rparen", value: char });
      i += 1;
      continue;
    }
    if (char === ",") {
      tokens.push({ type: "comma", value: char });
      i += 1;
      continue;
    }
    throw new CalculatorError(`Unsupported character "${char}" in expression.`);
  }
  return tokens;
}

export class CalculatorError extends Error {
  code = "calculator_error";
  status = 400;
}

class Parser {
  private pos = 0;
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private next(): Token | undefined {
    return this.tokens[this.pos++];
  }

  parse(): number {
    const value = this.parseExpression();
    if (this.pos < this.tokens.length) throw new CalculatorError("Unexpected trailing input in expression.");
    if (!Number.isFinite(value)) throw new CalculatorError("The result is not a finite number.");
    return value;
  }

  private parseExpression(): number {
    let left = this.parseTerm();
    while (this.peek()?.type === "op" && (this.peek()?.value === "+" || this.peek()?.value === "-")) {
      const op = this.next()!.value;
      const right = this.parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  private parseTerm(): number {
    let left = this.parseUnary();
    for (;;) {
      const token = this.peek();
      if (token?.type === "op" && (token.value === "*" || token.value === "/" || token.value === "%")) {
        this.next();
        const right = this.parseUnary();
        if (token.value === "*") left *= right;
        else if (token.value === "/") {
          if (right === 0) throw new CalculatorError("Division by zero.");
          left /= right;
        } else left %= right;
      } else if (token?.type === "number" || token?.type === "ident" || token?.type === "lparen") {
        // Implicit multiplication: 2(3+4), 3pi
        left *= this.parseUnary();
      } else break;
    }
    return left;
  }

  private parseUnary(): number {
    const token = this.peek();
    if (token?.type === "op" && (token.value === "-" || token.value === "+")) {
      this.next();
      const value = this.parseUnary();
      return token.value === "-" ? -value : value;
    }
    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePostfix();
    const token = this.peek();
    if (token?.type === "op" && token.value === "^") {
      this.next();
      const exponent = this.parseUnary();
      return base ** exponent;
    }
    return base;
  }

  private parsePostfix(): number {
    let value = this.parsePrimary();
    while (this.peek()?.type === "op" && this.peek()?.value === "!") {
      this.next();
      if (!Number.isInteger(value) || value < 0 || value > 170) throw new CalculatorError("Factorial requires an integer between 0 and 170.");
      let result = 1;
      for (let n = 2; n <= value; n += 1) result *= n;
      value = result;
    }
    // "%" is a percent suffix only when no operand follows it (7% = 0.07, 7%3 = modulo).
    const percent = this.peek();
    const after = this.tokens[this.pos + 1];
    const followedByOperand = after?.type === "number" || after?.type === "ident" || after?.type === "lparen";
    if (percent?.type === "op" && percent.value === "%" && !followedByOperand) {
      this.next();
      value /= 100;
    }
    return value;
  }

  private parsePrimary(): number {
    const token = this.next();
    if (!token) throw new CalculatorError("Expression ended unexpectedly.");
    if (token.type === "number") {
      const value = Number(token.value);
      if (!Number.isFinite(value)) throw new CalculatorError(`"${token.value}" is not a valid number.`);
      return value;
    }
    if (token.type === "lparen") {
      const value = this.parseExpression();
      if (this.next()?.type !== "rparen") throw new CalculatorError("Missing closing parenthesis.");
      return value;
    }
    if (token.type === "ident") {
      const name = token.value.toLowerCase();
      if (this.peek()?.type === "lparen") {
        this.next();
        const args: number[] = [];
        if (this.peek()?.type !== "rparen") {
          args.push(this.parseExpression());
          while (this.peek()?.type === "comma") {
            this.next();
            args.push(this.parseExpression());
          }
        }
        if (this.next()?.type !== "rparen") throw new CalculatorError(`Missing closing parenthesis for ${name}().`);
        const fn = FUNCTIONS[name];
        if (!fn) throw new CalculatorError(`Unknown function "${name}". Available: ${Object.keys(FUNCTIONS).join(", ")}.`);
        return fn(...args);
      }
      if (name in CONSTANTS) return CONSTANTS[name];
      throw new CalculatorError(`Unknown symbol "${token.value}". Known constants: pi, e, tau.`);
    }
    throw new CalculatorError(`Unexpected token "${token.value}".`);
  }
}

export interface CalculatorResult {
  expression: string;
  normalized: string;
  result: number;
  formatted: string;
}

export function evaluateExpression(input: string): CalculatorResult {
  if (!input || input.trim().length === 0) throw new CalculatorError("Expression is empty.");
  if (input.length > 500) throw new CalculatorError("Expression is too long (max 500 characters).");
  const value = new Parser(tokenize(input)).parse();
  const rounded = Math.abs(value) >= 1e15 || (Math.abs(value) < 1e-9 && value !== 0) ? value : Number(value.toPrecision(12));
  return {
    expression: input.trim(),
    normalized: input.replace(/\s+/g, ""),
    result: rounded,
    formatted: Number.isInteger(rounded) ? rounded.toLocaleString("en-US") : String(rounded),
  };
}

export const calculatorToolDefinition = {
  name: "calculator",
  description:
    "Evaluate a mathematical expression exactly. Use this for any arithmetic, percentages, powers, roots, trigonometry or statistics instead of computing mentally. Returns the numeric result.",
  parameters: {
    type: "object",
    properties: {
      expression: {
        type: "string",
        description: "Expression to evaluate, e.g. '(1250 * 1.075) ^ 3 / 12' or 'sqrt(2) * pi'.",
      },
    },
    required: ["expression"],
  },
} as const;
