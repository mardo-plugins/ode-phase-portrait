import {sin, cos} from "./trig.js";

const functions = new Map([
  ["sin", sin], ["cos", cos], ["tan", Math.tan], ["asin", Math.asin],
  ["acos", Math.acos], ["atan", Math.atan], ["sinh", Math.sinh], ["cosh", Math.cosh],
  ["tanh", Math.tanh], ["exp", Math.exp], ["log", Math.log], ["sqrt", Math.sqrt],
  ["abs", Math.abs], ["sign", Math.sign], ["min", Math.min], ["max", Math.max],
  ["atan2", Math.atan2], ["pow", Math.pow]
]);
const constants = new Map([["pi", Math.PI], ["e", Math.E]]);

export function isName(s) {
  return /^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(s) && s !== "t" && !functions.has(s) && !constants.has(s);
}

function lex(source) {
  const tokens = [];
  const tokenPattern = /\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[-+*/^(),]/y;
  for (let i = 0; i < source.length;) {
    tokenPattern.lastIndex = i;
    const match = tokenPattern.exec(source);
    if (!match) throw Error("Unexpected character at column " + (i + 1) + ".");
    if (match[0].trim()) tokens.push(match[0]);
    if (tokens.length > 256) throw Error("Expression exceeds 256 tokens.");
    i = tokenPattern.lastIndex;
  }
  return tokens;
}

// Recursive descent builds an arithmetic closure tree. Only indexed state reads,
// bound numbers and the functions above can appear in the resulting expression.
export function expression(source, names, params = {}) {
  const tokens = lex(source);
  let index = 0, depth = 0, timeDependent = false;
  function accept(symbol) {
    if (tokens[index] !== symbol) return false;
    index++;
    return true;
  }
  function requireSymbol(symbol) {
    if (!accept(symbol)) throw Error("Expected “" + symbol + "” at token " + (index + 1) + ".");
  }
  function atom() {
    if (accept("(")) {
      const inner = sum();
      requireSymbol(")");
      return inner;
    }
    const name = tokens[index++];
    if (!name || !/^[A-Za-z\d.]/.test(name)) throw Error("Expected an expression at token " + index + ".");
    if (/^[\d.]/.test(name)) {
      const value = Number(name);
      if (!Number.isFinite(value)) throw Error("Non-finite numeric literal.");
      return () => value;
    }
    if (functions.has(name)) {
      const fn = functions.get(name);
      requireSymbol("(");
      const a = sum();
      if (["min", "max", "pow", "atan2"].includes(name)) {
        requireSymbol(",");
        const b = sum();
        requireSymbol(")");
        return (t, y) => fn(a(t, y), b(t, y));
      }
      requireSymbol(")");
      return (t, y) => fn(a(t, y));
    }
    if (name === "t") {
      timeDependent = true;
      return t => t;
    }
    const j = names.indexOf(name);
    if (j >= 0) return (_, y) => y[j];
    const value = constants.has(name) ? constants.get(name) :
      Object.hasOwn(params, name) ? params[name] : undefined;
    if (!Number.isFinite(value)) throw Error("Unknown symbol “" + name + "”.");
    return () => value;
  }
  // Unary signs bind below powers. The exponent may itself be signed.
  function unary() {
    if (++depth > 48) throw Error("Expression nesting exceeds 48 levels.");
    let result;
    if (accept("+")) result = unary();
    else if (accept("-")) {
      const arg = unary();
      result = (t, y) => -arg(t, y);
    } else {
      const lhs = atom();
      if (accept("^")) {
        const rhs = unary();
        result = (t, y) => lhs(t, y) ** rhs(t, y);
      } else result = lhs;
    }
    depth--;
    return result;
  }
  function product() {
    let result = unary();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const op = tokens[index++], a = result, b = unary();
      result = op === "*" ? (t, y) => a(t, y) * b(t, y) : (t, y) => a(t, y) / b(t, y);
    }
    return result;
  }
  function sum() {
    let result = product();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const op = tokens[index++], a = result, b = product();
      result = op === "+" ? (t, y) => a(t, y) + b(t, y) : (t, y) => a(t, y) - b(t, y);
    }
    return result;
  }
  const calculate = sum();
  if (index !== tokens.length) throw Error("Unexpected token “" + tokens[index] + "”. Use explicit multiplication.");
  return {calculate, timeDependent};
}
