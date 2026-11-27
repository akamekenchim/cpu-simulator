// Types for the emscripten ES6 module `sim.js` built from web/api.c
// (-sMODULARIZE -sEXPORT_ES6 -sEXPORT_NAME=createSim
//  -sEXPORTED_RUNTIME_METHODS=cwrap,UTF8ToString,HEAPU8).
// Only the runtime members WasmCpu actually uses are declared.

export type CType = 'number' | 'string' | 'boolean' | null;

export interface SimModule {
  /** Wraps an exported C function `_name` (pass the name WITHOUT the leading underscore). */
  cwrap(name: string, returnType: CType, argTypes: readonly Exclude<CType, null>[]): (...args: (number | string)[]) => number | string;
  UTF8ToString(ptr: number, maxBytesToRead?: number): string;
  /** View over the wasm linear memory. May be replaced if memory grows: always read it fresh. */
  HEAPU8: Uint8Array;
}

/** Each call instantiates a NEW module with its own C static state. */
declare function createSim(moduleArg?: Record<string, unknown>): Promise<SimModule>;
export default createSim;
