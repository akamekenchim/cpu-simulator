// CPU hook for the UI. Only talks to the CpuEngine interface (WASM-backed in production).
//
// Flow: action (step/run tick) -> engine mutates -> engine.getState() (immutable snapshot)
//       -> computeDiff(prevState, nextState) -> setState + setDiff -> components render.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeDiff, emptyDiff,
  type CpuEngine, type CpuState, type MemAccess, type ParseError, type ProgramInfo, type ProgramSummary, type StateDiff,
} from '../engine/index.ts';
import { mergeDiff } from '../engine/diff.ts';

export const DEFAULT_SPEED_MS = 400;
/** Default budget of one Run (infinite loop -> STEP_LIMIT). A program can set a smaller
 *  ProgramInfo.stepLimit so students hit STEP_LIMIT quickly during an animated Run. */
export const RUN_STEP_LIMIT = 10_000;
/** Minimum tick interval; a smaller speedMs runs several instructions per tick instead of a denser setInterval. */
const MIN_TICK_MS = 16;

export interface UseCpu {
  programs: ProgramSummary[];
  program: ProgramInfo;
  state: CpuState;
  diff: StateDiff;
  running: boolean;
  speedMs: number;
  setSpeed(ms: number): void;
  load(id: number): void;
  loadSource(src: string): ParseError[];
  step(): void;
  run(): void;
  pause(): void;
  reset(): void;
  /** "Run to end": stops the timer, runs synchronously (no animation) until halted/fault/stepLimit. */
  runToEnd(): void;
  /** Effective step budget of the current program = program.stepLimit ?? RUN_STEP_LIMIT. */
  stepLimit: number;
  lastMemWrite?: number;
  /** Memory accesses of the LAST instruction of the latest update (= state.access). Empty after reset/load. */
  access: MemAccess;
  /** Start address of the latest access (write first, then read; if the last instruction did not
   *  touch memory, the lowest changed byte of the diff; otherwise keep the old value). Lets the
   *  Memory view auto-scroll. */
  lastMemAccess?: number;
}

interface Core { engine: CpuEngine; programs: ProgramSummary[]; program: ProgramInfo; state: CpuState }

function initCore(engine: CpuEngine, initialId?: number): Core {
  const programs = engine.listPrograms();
  const id = initialId ?? programs[0]?.id ?? 0;
  const program = engine.load(id);
  return { engine, programs, program, state: engine.getState() };
}

/** `engine` is captured on first render; passing a different engine later is ignored
 *  (remount the component with a new `key` to switch engines). */
export function useCpu(engineArg: CpuEngine, initialProgramId?: number): UseCpu {
  // Lazy init: the first program is loaded once per component instance.
  const [core] = useState<Core>(() => initCore(engineArg, initialProgramId));
  const engine = core.engine;

  const [programs] = useState(core.programs);
  const [program, setProgram] = useState<ProgramInfo>(core.program);
  const [state, setState] = useState<CpuState>(core.state);
  const [diff, setDiff] = useState<StateDiff>(emptyDiff);
  const [running, setRunning] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const [lastMemWrite, setLastMemWrite] = useState<number | undefined>(undefined);
  const [lastMemAccess, setLastMemAccess] = useState<number | undefined>(undefined);

  const stepLimit = program.stepLimit ?? RUN_STEP_LIMIT;

  // Latest state for timer callbacks (avoids stale closures).
  const stateRef = useRef(state);
  const runCountRef = useRef(0);   // instructions executed in the current Run
  // Synchronous copy of `running`: setRunning(false) only takes effect after render, so an
  // interval tick can slip in between (e.g. right after runToEnd). Ticks check this ref first.
  const runningRef = useRef(false);
  const setRun = useCallback((v: boolean) => { runningRef.current = v; setRunning(v); }, []);

  /** Pushes a new engine state and its diff against the previous state into React. */
  const commit = useCallback((d: StateDiff, next: CpuState) => {
    stateRef.current = next;
    setState(next);
    setDiff(d);
    let lo: number | undefined;
    if (d.mem.size > 0) {
      // No Math.min(...set): a merged diff (runToEnd) can be huge -> spreading overflows the stack.
      lo = Infinity;
      for (const a of d.mem) if (a < lo) lo = a;
      setLastMemWrite(lo);
    }
    const hit = next.access.writes[0]?.addr ?? next.access.reads[0]?.addr ?? lo;
    if (hit !== undefined) setLastMemAccess(hit);
  }, []);

  const resync = useCallback(() => {
    const next = engine.getState();
    stateRef.current = next;
    setState(next);
    setDiff(emptyDiff());
    setLastMemWrite(undefined);
    setLastMemAccess(undefined);
  }, [engine]);

  const step = useCallback(() => {
    if (stateRef.current.halted) return;
    const prev = stateRef.current;
    engine.step();
    const next = engine.getState();
    commit(computeDiff(prev, next), next);
  }, [engine, commit]);

  const pause = useCallback(() => setRun(false), [setRun]);

  const run = useCallback(() => {
    if (stateRef.current.halted) return;
    runCountRef.current = 0;
    setRun(true);
  }, [setRun]);

  const runToEnd = useCallback(() => {
    if (stateRef.current.halted) return;
    // During an animated Run only the rest of its budget is used; otherwise the whole stepLimit.
    const budget = runningRef.current ? Math.max(0, stepLimit - runCountRef.current) : stepLimit;
    setRun(false);
    const prev = stateRef.current;
    // engine.run(n) = api_run(n): a single call, the whole loop runs inside C instead of one JS
    // round-trip per instruction. n steps without halting -> STEP_LIMIT (same as animated Run).
    engine.run(budget);
    const next = engine.getState();
    runCountRef.current += next.steps - prev.steps;
    // Merged diff = first vs last state: the UI highlights everything that differs from before the click.
    commit(computeDiff(prev, next), next);
  }, [engine, commit, setRun, stepLimit]);

  const reset = useCallback(() => {
    setRun(false);
    engine.reset();
    resync();
  }, [engine, resync, setRun]);

  const load = useCallback((id: number) => {
    setRun(false);
    setProgram(engine.load(id));
    resync();
  }, [engine, resync, setRun]);

  const loadSource = useCallback((src: string): ParseError[] => {
    const r = engine.loadSource(src);
    setRun(false);
    if (!r.ok) {
      // Compile failed: C (api_load_source) already wiped registers/flags/memory/stack;
      // re-read the state so the UI shows the reset CPU.
      resync();
      return r.errors;
    }
    setProgram(r.program);
    resync();
    return [];
  }, [engine, resync, setRun]);

  const setSpeed = useCallback((ms: number) => {
    setSpeedMs(Math.max(1, Math.round(ms)));
  }, []);

  // Run timer. Cleaned up on pause/speed change/unmount -> no leaked interval (also under StrictMode
  // mount-unmount-mount: the old effect is cleaned up before the new one creates its interval).
  useEffect(() => {
    if (!running) return;
    const tickMs = Math.max(speedMs, MIN_TICK_MS);
    const perTick = Math.max(1, Math.round(MIN_TICK_MS / speedMs)); // fast speed -> batch instructions

    const id = window.setInterval(() => {
      if (!runningRef.current) return;   // paused/runToEnd but the effect is not cleaned up yet
      let d = emptyDiff();
      let prev = stateRef.current;
      let stop = false;
      for (let i = 0; i < perTick; i++) {
        if (runCountRef.current >= stepLimit) {
          // run(0) = api_run(0): executes nothing, only sets STEP_LIMIT if not halted.
          engine.run(0);
          stop = true;
          break;
        }
        const f = engine.step();
        runCountRef.current++;
        const next = engine.getState();
        d = perTick === 1 ? computeDiff(prev, next) : mergeDiff(d, computeDiff(prev, next));
        prev = next;
        if (f !== 'NONE' || next.halted) { stop = true; break; }
      }
      const next = engine.getState();
      commit(d, next);
      if (stop) setRun(false);
    }, tickMs);

    return () => window.clearInterval(id);
  }, [running, speedMs, engine, commit, setRun, stepLimit]);

  return {
    programs, program, state, diff, running, speedMs, setSpeed,
    load, loadSource, step, run, pause, reset, runToEnd, stepLimit, lastMemWrite,
    access: state.access, lastMemAccess,
  };
}
