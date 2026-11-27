// Hook quản lý CPU cho UI. Không biết engine là mock hay WASM: chỉ dùng interface CpuEngine.
//
// Luồng: action (step/run tick) -> engine mutate -> engine.getState() (snapshot bất biến)
//        -> computeDiff(stateTrước, stateSau) -> setState + setDiff -> component render.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createEngine, computeDiff, emptyDiff,
  type CpuEngine, type CpuState, type ParseError, type ProgramInfo, type ProgramSummary, type StateDiff,
} from '../engine/index.ts';
import { mergeDiff } from '../engine/diff.ts';

export const DEFAULT_SPEED_MS = 400;
/** Giới hạn an toàn cho một lần Run (vòng vô hạn -> STEP_LIMIT). */
export const RUN_STEP_LIMIT = 10_000;
/** Khoảng cách tick tối thiểu; speedMs nhỏ hơn thì chạy nhiều lệnh mỗi tick thay vì setInterval dày. */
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
  lastMemWrite?: number;
}

interface Core { engine: CpuEngine; programs: ProgramSummary[]; program: ProgramInfo; state: CpuState }

function initCore(engine: CpuEngine, initialId?: number): Core {
  const programs = engine.listPrograms();
  const id = initialId ?? programs[0]?.id ?? 0;
  const program = engine.load(id);
  return { engine, programs, program, state: engine.getState() };
}

export function useCpu(engineArg?: CpuEngine, initialProgramId?: number): UseCpu {
  // Lazy init: engine + chương trình đầu tiên chỉ tạo 1 lần cho mỗi instance component.
  const [core] = useState<Core>(() => initCore(engineArg ?? createEngine(), initialProgramId));
  const engine = core.engine;

  const [programs] = useState(core.programs);
  const [program, setProgram] = useState<ProgramInfo>(core.program);
  const [state, setState] = useState<CpuState>(core.state);
  const [diff, setDiff] = useState<StateDiff>(emptyDiff);
  const [running, setRunning] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const [lastMemWrite, setLastMemWrite] = useState<number | undefined>(undefined);

  // State mới nhất cho callback của timer (tránh stale closure).
  const stateRef = useRef(state);
  const runCountRef = useRef(0);   // số lệnh đã chạy trong lần Run hiện tại

  /** Đọc state từ engine, tính diff so với state trước, đẩy vào React. */
  const commit = useCallback((d: StateDiff, next: CpuState) => {
    stateRef.current = next;
    setState(next);
    setDiff(d);
    if (d.mem.size > 0) setLastMemWrite(Math.min(...d.mem));
  }, []);

  const resync = useCallback(() => {
    const next = engine.getState();
    stateRef.current = next;
    setState(next);
    setDiff(emptyDiff());
    setLastMemWrite(undefined);
  }, [engine]);

  const step = useCallback(() => {
    if (stateRef.current.halted) return;
    const prev = stateRef.current;
    engine.step();
    const next = engine.getState();
    commit(computeDiff(prev, next), next);
  }, [engine, commit]);

  const pause = useCallback(() => setRunning(false), []);

  const run = useCallback(() => {
    if (stateRef.current.halted) return;
    runCountRef.current = 0;
    setRunning(true);
  }, []);

  const reset = useCallback(() => {
    setRunning(false);
    engine.reset();
    resync();
  }, [engine, resync]);

  const load = useCallback((id: number) => {
    setRunning(false);
    setProgram(engine.load(id));
    resync();
  }, [engine, resync]);

  const loadSource = useCallback((src: string): ParseError[] => {
    if (!engine.loadSource) return [{ line: 1, message: 'Engine hiện tại chưa hỗ trợ nạp source' }];
    const r = engine.loadSource(src);
    if (!r.ok) return r.errors;   // chương trình + state cũ giữ nguyên
    setRunning(false);
    setProgram(r.program);
    resync();
    return [];
  }, [engine, resync]);

  const setSpeed = useCallback((ms: number) => {
    setSpeedMs(Math.max(1, Math.round(ms)));
  }, []);

  // Timer Run. Cleanup khi pause/đổi speed/unmount -> không leak interval (kể cả StrictMode
  // mount-unmount-mount: effect cũ bị cleanup trước khi effect mới tạo interval).
  useEffect(() => {
    if (!running) return;
    const tickMs = Math.max(speedMs, MIN_TICK_MS);
    const perTick = Math.max(1, Math.round(MIN_TICK_MS / speedMs)); // speed nhanh -> gộp lệnh

    const id = window.setInterval(() => {
      let d = emptyDiff();
      let prev = stateRef.current;
      let stop = false;
      for (let i = 0; i < perTick; i++) {
        if (runCountRef.current >= RUN_STEP_LIMIT) {
          // run(0) = api_run(0): không chạy lệnh nào, chỉ đặt fault STEP_LIMIT nếu chưa halted.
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
      if (stop) setRunning(false);
    }, tickMs);

    return () => window.clearInterval(id);
  }, [running, speedMs, engine, commit]);

  return {
    programs, program, state, diff, running, speedMs, setSpeed,
    load, loadSource, step, run, pause, reset, lastMemWrite,
  };
}
