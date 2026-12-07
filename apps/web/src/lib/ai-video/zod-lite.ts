/**
 * A tiny subset of zod — only what the AI Video edit-script schema uses.
 *
 * Lumio Booking ships no zod, and a new npm dependency means a new lock file;
 * this keeps the AI Video port dependency-free. Same API shape as zod for the
 * parts used (z.object/strict/superRefine, string/number/boolean/literal/enum,
 * array, union, optional/nullable/default, safeParse/parse, z.infer), and the
 * same behaviour that matters: unknown keys are stripped (or rejected after
 * .strict()), defaults fill in undefined, every issue carries a path.
 */

export type Issue = { code: string; message: string; path: Array<string | number> };

export class ZodError extends Error {
  constructor(public issues: Issue[]) {
    super(issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; '));
    this.name = 'ZodError';
  }
}

export type Ctx = { issues: Issue[]; path: Array<string | number> };
export type RefineCtx = { addIssue: (i: { code?: string; message: string; path?: Array<string | number> }) => void };
export const NO: unique symbol = Symbol('invalid');
export type Out<T> = T | typeof NO;

export type SafeParse<T> = { success: true; data: T } | { success: false; error: ZodError };

export abstract class ZodType<T> {
  /** phantom, for z.infer */
  readonly _output!: T;
  abstract _run(v: unknown, ctx: Ctx): Out<T>;

  fail(ctx: Ctx, message: string, code = 'invalid_type'): typeof NO {
    ctx.issues.push({ code, message, path: [...ctx.path] });
    return NO;
  }

  safeParse(v: unknown): SafeParse<T> {
    const ctx: Ctx = { issues: [], path: [] };
    const out = this._run(v, ctx);
    if (ctx.issues.length || out === NO) return { success: false, error: new ZodError(ctx.issues.length ? ctx.issues : [{ code: 'invalid', message: 'Invalid', path: [] }]) };
    return { success: true, data: out as T };
  }

  parse(v: unknown): T {
    const r = this.safeParse(v);
    if (!r.success) throw r.error;
    return r.data;
  }

  optional(): ZodOptional<T> { return new ZodOptional(this); }
  nullable(): ZodNullable<T> { return new ZodNullable(this); }
  default(d: Exclude<T, undefined>): ZodDefault<Exclude<T, undefined>> { return new ZodDefault(this as unknown as ZodType<Exclude<T, undefined>>, d); }
  array(): ZodArray<T> { return new ZodArray(this); }
}

export class ZodOptional<T> extends ZodType<T | undefined> {
  constructor(public inner: ZodType<T>) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T | undefined> { return v === undefined ? undefined : this.inner._run(v, ctx); }
}
export class ZodNullable<T> extends ZodType<T | null> {
  constructor(public inner: ZodType<T>) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T | null> { return v === null ? null : this.inner._run(v, ctx); }
}
export class ZodDefault<T> extends ZodType<T> {
  constructor(public inner: ZodType<T>, public d: T) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T> {
    if (v !== undefined) return this.inner._run(v, ctx);
    return typeof this.d === 'object' && this.d !== null ? JSON.parse(JSON.stringify(this.d)) : this.d;
  }
}

export class ZodString extends ZodType<string> {
  checks: Array<(s: string, ctx: Ctx) => boolean> = [];
  doTrim = false;
  _run(v: unknown, ctx: Ctx): Out<string> {
    if (typeof v !== 'string') return this.fail(ctx, `Expected string, received ${v === null ? 'null' : typeof v}`);
    const s = this.doTrim ? v.trim() : v;
    let ok = true;
    for (const c of this.checks) if (!c(s, ctx)) ok = false;
    return ok ? s : NO;
  }
  add(c: (s: string, ctx: Ctx) => boolean): this { const n = Object.create(Object.getPrototypeOf(this)) as this; Object.assign(n, this); n.checks = [...this.checks, c]; return n; }
  min(n: number, message?: string) { return this.add((s, ctx) => (s.length >= n ? true : (this.fail(ctx, message ?? `String must contain at least ${n} character(s)`, 'too_small'), false))); }
  max(n: number, message?: string) { return this.add((s, ctx) => (s.length <= n ? true : (this.fail(ctx, message ?? `String must contain at most ${n} character(s)`, 'too_big'), false))); }
  regex(re: RegExp, message?: string) { return this.add((s, ctx) => (re.test(s) ? true : (this.fail(ctx, message ?? 'Invalid', 'invalid_string'), false))); }
  uuid(message?: string) { return this.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, message ?? 'Invalid uuid'); }
  trim() { const n = this.add(() => true); n.doTrim = true; return n; }
}

export class ZodNumber extends ZodType<number> {
  checks: Array<(n: number, ctx: Ctx) => boolean> = [];
  _run(v: unknown, ctx: Ctx): Out<number> {
    if (typeof v !== 'number' || Number.isNaN(v)) return this.fail(ctx, `Expected number, received ${v === null ? 'null' : typeof v}`);
    let ok = true;
    for (const c of this.checks) if (!c(v, ctx)) ok = false;
    return ok ? v : NO;
  }
  add(c: (n: number, ctx: Ctx) => boolean): this { const n = Object.create(Object.getPrototypeOf(this)) as this; Object.assign(n, this); n.checks = [...this.checks, c]; return n; }
  min(m: number, message?: string) { return this.add((n, ctx) => (n >= m ? true : (this.fail(ctx, message ?? `Number must be greater than or equal to ${m}`, 'too_small'), false))); }
  max(m: number, message?: string) { return this.add((n, ctx) => (n <= m ? true : (this.fail(ctx, message ?? `Number must be less than or equal to ${m}`, 'too_big'), false))); }
  int(message?: string) { return this.add((n, ctx) => (Number.isInteger(n) ? true : (this.fail(ctx, message ?? 'Expected integer, received float'), false))); }
  nonnegative() { return this.min(0); }
  positive() { return this.add((n, ctx) => (n > 0 ? true : (this.fail(ctx, 'Number must be greater than 0', 'too_small'), false))); }
}

export class ZodBoolean extends ZodType<boolean> {
  _run(v: unknown, ctx: Ctx): Out<boolean> { return typeof v === 'boolean' ? v : this.fail(ctx, `Expected boolean, received ${v === null ? 'null' : typeof v}`); }
}

export class ZodLiteral<T extends string | number | boolean> extends ZodType<T> {
  constructor(public value: T) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T> { return v === this.value ? this.value : this.fail(ctx, `Invalid literal value, expected ${JSON.stringify(this.value)}`, 'invalid_literal'); }
}

export class ZodEnum<T extends string> extends ZodType<T> {
  constructor(readonly options: readonly T[]) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T> {
    return typeof v === 'string' && (this.options as readonly string[]).includes(v) ? (v as T) : this.fail(ctx, `Invalid enum value. Expected ${this.options.map((o) => `'${o}'`).join(' | ')}, received '${String(v)}'`, 'invalid_enum_value');
  }
}

export class ZodArray<T> extends ZodType<T[]> {
  lo = -1;
  hi = Infinity;
  constructor(public item: ZodType<T>) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T[]> {
    if (!Array.isArray(v)) return this.fail(ctx, `Expected array, received ${v === null ? 'null' : typeof v}`);
    let ok = true;
    if (v.length < this.lo) { this.fail(ctx, `Array must contain at least ${this.lo} element(s)`, 'too_small'); ok = false; }
    if (v.length > this.hi) { this.fail(ctx, `Array must contain at most ${this.hi} element(s)`, 'too_big'); ok = false; }
    const out: T[] = [];
    v.forEach((x, i) => {
      ctx.path.push(i);
      const r = this.item._run(x, ctx);
      ctx.path.pop();
      if (r === NO) ok = false;
      else out.push(r as T);
    });
    return ok ? out : NO;
  }
  copy(): ZodArray<T> { const n = new ZodArray(this.item); n.lo = this.lo; n.hi = this.hi; return n; }
  min(n: number) { const c = this.copy(); c.lo = n; return c; }
  max(n: number) { const c = this.copy(); c.hi = n; return c; }
}

export type Shape = Record<string, ZodType<unknown>>;
type OptionalKeys<S extends Shape> = { [K in keyof S]: undefined extends S[K]['_output'] ? K : never }[keyof S];
type RequiredKeys<S extends Shape> = Exclude<keyof S, OptionalKeys<S>>;
type Flat<T> = { [K in keyof T]: T[K] } & {};
export type ObjectOut<S extends Shape> = Flat<{ [K in RequiredKeys<S>]: S[K]['_output'] } & { [K in OptionalKeys<S>]?: S[K]['_output'] }>;

export class ZodObject<S extends Shape> extends ZodType<ObjectOut<S>> {
  isStrict = false;
  refiners: Array<(v: ObjectOut<S>, ctx: RefineCtx) => void> = [];
  constructor(readonly shape: S) { super(); }
  _run(v: unknown, ctx: Ctx): Out<ObjectOut<S>> {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return this.fail(ctx, `Expected object, received ${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v}`);
    const src = v as Record<string, unknown>;
    let ok = true;
    if (this.isStrict) {
      const extra = Object.keys(src).filter((k) => !(k in this.shape));
      if (extra.length) { this.fail(ctx, `Unrecognized key(s) in object: ${extra.map((k) => `'${k}'`).join(', ')}`, 'unrecognized_keys'); ok = false; }
    }
    const out: Record<string, unknown> = {};
    for (const [k, schema] of Object.entries(this.shape)) {
      ctx.path.push(k);
      const r = schema._run(src[k], ctx);
      ctx.path.pop();
      if (r === NO) ok = false;
      else if (r !== undefined || k in src) out[k] = r;
    }
    if (!ok) return NO;
    if (this.refiners.length) {
      const before = ctx.issues.length;
      const base = [...ctx.path];
      const rctx: RefineCtx = { addIssue: (i) => { ctx.issues.push({ code: i.code ?? 'custom', message: i.message, path: [...base, ...(i.path ?? [])] }); } };
      for (const f of this.refiners) f(out as ObjectOut<S>, rctx);
      if (ctx.issues.length > before) return NO;
    }
    return out as ObjectOut<S>;
  }
  copy(): ZodObject<S> { const n = new ZodObject(this.shape); n.isStrict = this.isStrict; n.refiners = [...this.refiners]; return n; }
  strict() { const c = this.copy(); c.isStrict = true; return c; }
  passthrough() { return this; }
  superRefine(f: (v: ObjectOut<S>, ctx: RefineCtx) => void) { const c = this.copy(); c.refiners.push(f); return c; }
}

export class ZodUnion<T> extends ZodType<T> {
  constructor(public options: ZodType<unknown>[]) { super(); }
  _run(v: unknown, ctx: Ctx): Out<T> {
    for (const o of this.options) {
      const sub: Ctx = { issues: [], path: [...ctx.path] };
      const r = o._run(v, sub);
      if (r !== NO && !sub.issues.length) return r as T;
    }
    return this.fail(ctx, 'Invalid input', 'invalid_union');
  }
}

export const string = () => new ZodString();
export const number = () => new ZodNumber();
export const boolean = () => new ZodBoolean();
export const literal = <T extends string | number | boolean>(v: T) => new ZodLiteral<T>(v);
// `enum` is a reserved word as a binding name; exported under its zod name below.
const enumOf = <T extends string>(options: readonly T[]) => new ZodEnum<T>(options);
export { enumOf as enum };
export const array = <T>(item: ZodType<T>) => new ZodArray<T>(item);
export const object = <S extends Shape>(shape: S) => new ZodObject<S>(shape);
export const union = <A extends ZodType<unknown>[]>(options: [...A]) => new ZodUnion<A[number]['_output']>(options);
export type TypeOf<T extends ZodType<unknown>> = T['_output'];
export type { TypeOf as infer };
