import type { CsgFile, Json, JsonObject } from './Graph';

/**
 * The page's formulas. CsgGraph takes values only, so what is written as "=bore / 2 + 8" is
 * worked out here, over the graph's parameters, before it is given the graph.
 *
 * A formula has numbers, names, + - * / % ^, brackets and the functions below. A name on its own
 * gives whatever the parameter holds: a list or a text too. A parameter can be a formula itself.
 */

const Functions: Record<string, (...values: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sqrt: Math.sqrt,
  // (angles in degrees, as in the graph)
  sin: (a) => Math.sin(a * Math.PI / 180), cos: (a) => Math.cos(a * Math.PI / 180), tan: (a) => Math.tan(a * Math.PI / 180),
  atan2: (y, x) => Math.atan2(y, x) * 180 / Math.PI,
};
const Arguments: Record<string, number> = { min: Infinity, max: Infinity, atan2: 2 };   // (the others take one)

/** What a formula comes to, without its "=". `value` looks a name up. Throws what is wrong with it. */
export function Calculate(formula: string, value: (name: string) => Json): Json {
  const tokens = formula.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|[A-Za-z_]\w*|\S/gi) ?? [];
  let at = 0;
  const take = (what: string) => tokens[at] === what && ++at > 0;
  const need = (what: string) => {
    if (!take(what))
      throw new Error(at < tokens.length ? `"${what}" was expected at "${tokens[at]}"` : `it ends where "${what}" was expected`);
  };
  const number = (v: Json): number => {
    if (typeof v !== 'number')
      throw new Error(`${JSON.stringify(v)} is not a number`);
    return v;
  };
  const sum = (): Json => {
    let left = product();
    for (;;) {
      if (take('+'))
        left = number(left) + number(product());
      else if (take('-'))
        left = number(left) - number(product());
      else
        return left;
    }
  };
  const product = (): Json => {
    let left = signed();
    for (;;) {
      if (take('*')) {
        left = number(left) * number(signed());
      } else if (take('/')) {
        left = number(left) / number(signed());
      } else if (take('%')) {
        const a = number(left), b = number(signed());
        left = a - Math.floor(a / b) * b;
      } else {
        return left;
      }
    }
  };
  const signed = (): Json => take('-') ? -number(signed()) : power();   // (-2 ^ 2 is -4)
  const power = (): Json => {
    const base = single();
    return take('^') ? number(base) ** number(signed()) : base;
  };
  const single = (): Json => {
    const token = tokens[at];
    if (token === undefined)
      throw new Error('it ends too soon');
    if (take('(')) {
      const inside = sum();
      need(')');
      return inside;
    }
    if (/^[\d.]/.test(token) && Number.isFinite(Number(token))) {
      ++at;
      return Number(token);
    }
    if (!/^[A-Za-z_]/.test(token))
      throw new Error(`"${token}" was not expected`);
    ++at;
    if (!take('('))
      return value(token);
    if (!Object.hasOwn(Functions, token))
      throw new Error(`there is no function "${token}"`);
    const given = [number(sum())];
    while (take(','))
      given.push(number(sum()));
    need(')');
    const most = Arguments[token] ?? 1;
    if (given.length > most || (most === 2 && given.length < 2))
      throw new Error(`${token} takes ${most === 1 ? 'one number' : 'two numbers'}`);
    return Functions[token](...given);
  };
  const result = sum();
  if (at < tokens.length)
    throw new Error(`"${tokens[at]}" was not expected`);
  if (typeof result === 'number' && !Number.isFinite(result))
    throw new Error('it does not come to a number');
  return result;
}

export const IsFormula = (value: unknown): value is string => typeof value === 'string' && value.startsWith('=');

/** The graph as CsgGraph takes it: its formulas worked out, its parameters gone. What is wrong is said as CsgGraph says it. */
export function Finish({ parameters = {}, ...file }: CsgFile): { graph: CsgFile | null, messages: string[] } {
  const messages: string[] = [];
  const known = new Map<string, Json>([['pi', Math.PI]]);
  const open = new Set<string>();
  const work = (value: Json): Json =>
    IsFormula(value) ? Calculate(value.slice(1), named)
      : Array.isArray(value) ? value.map(work)
        : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, work(v)])) : value;
  function named(name: string): Json {
    if (Object.hasOwn(parameters, name) && !open.has(name)) {
      if (!known.has(`=${name}`)) {
        open.add(name);
        try {
          known.set(`=${name}`, work(parameters[name]));
        } catch (error) {
          const { message } = error as Error;
          throw new Error(message.startsWith('in the parameter') ? message : `in the parameter "${name}", ${message}`, { cause: error });
        } finally {
          open.delete(name);
        }
      }
      return known.get(`=${name}`)!;
    }
    if (open.has(name))
      throw new Error(`the parameter "${name}" needs itself`);
    if (!known.has(name))
      throw new Error(`there is no parameter "${name}"`);
    return known.get(name)!;
  }
  const finished = (value: Json, at: string): Json => {
    if (IsFormula(value)) {
      try {
        return Calculate(value.slice(1), named);
      } catch (error) {
        messages.push(`graph: ${at}: ${value}: ${(error as Error).message}`);
        return null;
      }
    }
    return Array.isArray(value) ? value.map((v, i) => finished(v, `${at}/${i}`))
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, finished(v, `${at}/${key}`)])) : value;
  };
  const graph = finished(file as unknown as JsonObject, '') as unknown as CsgFile;
  return { graph: messages.length ? null : graph, messages };
}
