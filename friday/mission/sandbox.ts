/**
 * The isolated room in which skill code runs, on the PC and on the phone.
 *
 * Code goes into its own small JavaScript engine (QuickJS, compiled to
 * WebAssembly). That engine has no files, no network, no timers, no window and
 * no Node: only text goes in and only text comes out. Memory, stack and time
 * are limited, so an endless loop ends by itself. Every run gets a new engine.
 */
import type { QuickJSWASMModule } from "quickjs-emscripten-core";

export interface SandboxLimits { ms: number; outputChars: number }
export const SANDBOX_LIMITS: SandboxLimits = { ms: 700, outputChars: 1_000_000 };

const MEMORY_MB = 64;
/** The room itself is missing on this device (a very old WebView). It is not the fault of the code. */
export class SandboxMissing extends Error { constructor() { super("Skills cannot run on this device, because its web engine is too old."); this.name = "SandboxMissing"; } }

let engine: Promise<QuickJSWASMModule> | null = null;
function load(): Promise<QuickJSWASMModule> {
  return (engine ||= (async () => {
    try {
      const [core, variant] = await Promise.all([import("quickjs-emscripten-core"), import("@jitl/quickjs-singlefile-mjs-release-sync")]);
      // The engine's own memory limit does not count long texts, so the memory it is given simply ends at 64 MB.
      const room = core.newVariant(variant.default as never, { wasmMemory: new WebAssembly.Memory({ initial: 256, maximum: MEMORY_MB * 16 }) });
      return await core.newQuickJSWASMModuleFromVariant(room);
    } catch { engine = null; throw new SandboxMissing(); }
  })());
}

/** What one run really used. */
export interface RoomUse { ms?: number; kb?: number }

/** Runs `run(input, data)` of the code. Input and result are plain JSON. */
export async function runIsolated(code: string, input: unknown, data?: unknown, limits: Partial<SandboxLimits> = {}, use: RoomUse = {}): Promise<unknown> {
  const l = { ...SANDBOX_LIMITS, ...limits }, quick = await load(), began = performance.now();
  const runtime = quick.newRuntime();
  runtime.setMaxStackSize(512 * 1024);
  const until = Date.now() + l.ms; let late = false;
  runtime.setInterruptHandler(() => (late ||= Date.now() > until));
  const vm = runtime.newContext(); let broken = true;
  try {
    for (const [name, value] of [["__input", input], ["__data", data]] as const) { const h = vm.newString(JSON.stringify(value ?? null)); vm.setProp(vm.global, name, h); h.dispose(); }
    const r = vm.evalCode(`"use strict";(() => {const input=JSON.parse(__input),data=JSON.parse(__data);delete globalThis.__input;delete globalThis.__data;
const run=(() => {${code}
;return run;})();
const out=run(input,data);
if(out===undefined)throw new Error("run() returned nothing.");
if(out&&typeof out.then==="function")throw new Error("run() must return its result directly, not a promise.");
return JSON.stringify(out);})()`, "skill.js");
    if (r.error) {
      const e = vm.dump(r.error) as { name?: string; message?: string } | string; r.error.dispose();
      broken = late || typeof e === "string" || !e?.message || /memory|stack/i.test(e.message);
      throw new Error(late ? `It ran longer than ${l.ms} ms and was stopped.` : typeof e === "string" ? e : `${e?.name || "Error"}: ${e?.message || "it used too much memory"}`.slice(0, 400));
    }
    const value = vm.unwrapResult(r), text = vm.dump(value) as unknown; value.dispose(); broken = false;
    if (typeof text !== "string") throw new Error("The result is not plain data.");
    if (text.length > l.outputChars) throw new Error("The result is too large.");
    return JSON.parse(text);
  } finally {
    use.ms = Math.round((performance.now() - began) * 10) / 10;
    if (!broken) try { const h = runtime.computeMemoryUsage(), m = vm.dump(h) as { memory_used_size?: number }; h.dispose(); if (m.memory_used_size) use.kb = Math.round(m.memory_used_size / 1024); } catch { /* only a number for the control center */ }
    // An engine that ran out of time or memory is thrown away whole instead of being tidied up.
    if (broken) engine = null; else { vm.dispose(); runtime.dispose(); }
  }
}
