// Shared state of the "✎ Tự viết ASM" mode, used by ControlBar (dropdown, run buttons) and
// CodePanel (in-place editor). Each component only receives props.
//
// Model: `custom` = the dropdown is on "Tự viết ASM". The draft is assembled lazily: Step / Run /
// Run-to-end / Reset call ensureLoaded(), which loads the draft into the engine when it differs
// from what is currently loaded (or when the loaded program is not the custom one).
//
// Rule: when the code on screen differs from the code the engine runs, the CPU is zeroed
// (cpu.reset(): registers, flags, memory, steps). Otherwise a student would see a demo's or an
// old draft's state and think their own code produced it. Concretely:
//  - select(custom) from a demo resets once (re-selecting custom while already custom does not);
//  - setDraft / copyDemo reset ONCE at the clean -> dirty transition, not on every keystroke.
// loadedRef is NOT cleared by the reset, so ensureLoaded still loads only when the text changed;
// editing the text back to exactly the loaded source makes it clean again with the CPU at the
// program start, which is fine.

import { useCallback, useEffect, useRef, useState } from 'react';
import { CUSTOM_PROGRAM_ID, type ParseError } from '../engine/types.ts';
import { DEMOS } from '../engine/demos.ts';
import type { UseCpu } from './useCpu.ts';

export interface UseEditor {
  /** Dropdown is on "Tự viết ASM". */
  custom: boolean;
  draft: string;
  /** Parse errors of the last failed load; cleared as soon as the draft changes. */
  errors: ParseError[];
  /** Draft is blank -> nothing to run. */
  blank: boolean;
  /** The engine currently runs exactly the draft text (safe to show rip / fault state). */
  clean: boolean;
  setDraft(src: string): void;
  /** Dropdown change: custom id enters the editor mode, a demo id loads that demo. */
  select(id: number): void;
  /** Loads the draft if needed. Returns false (and fills `errors`) when it cannot run. */
  ensureLoaded(): boolean;
  /** Replace the draft with a demo's source (does not touch the running program). */
  copyDemo(id: number): void;
}

export function useEditor(cpu: UseCpu): UseEditor {
  const [custom, setCustom] = useState(false);
  const [draft, setDraftState] = useState('');
  const [errors, setErrors] = useState<ParseError[]>([]);
  // Source last successfully loaded as the custom program (null = never / replaced by a demo).
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  // Synchronous mirror of loadedSrc: several actions in one tick must load only once.
  const loadedRef = useRef<string | null>(null);
  // Synchronous mirror of `custom` so select() can tell "already custom" without a stale closure.
  const customRef = useRef(false);
  const { load, loadSource, reset } = cpu;
  const isCustomLoaded = cpu.program.id === CUSTOM_PROGRAM_ID;
  const clean = custom && isCustomLoaded && loadedSrc === draft;
  const blank = draft.trim() === '';

  // Latest values for ensureLoaded, which handlers call right after a state change.
  const live = useRef({ draft, clean, blank });
  useEffect(() => { live.current = { draft, clean, blank }; });

  // Draft is about to become `src`: if the engine was running exactly the old draft and `src`
  // differs from the loaded text, zero the CPU. live.current.clean is flipped synchronously so a
  // second change in the same tick (before the effect refreshes `live`) does not reset again.
  const leaveClean = useCallback((src: string) => {
    if (live.current.clean && src !== loadedRef.current) {
      live.current = { ...live.current, clean: false };
      reset();
    }
  }, [reset]);

  const setDraft = useCallback((src: string) => {
    leaveClean(src);
    setDraftState(src);
    setErrors([]);
  }, [leaveClean]);

  const select = useCallback((id: number) => {
    setErrors([]);
    if (id === CUSTOM_PROGRAM_ID) {
      // Already in custom mode: nothing on screen changes, keep the CPU as is.
      if (!customRef.current) { customRef.current = true; reset(); setCustom(true); }
      return;
    }
    customRef.current = false;
    setCustom(false);
    setLoadedSrc(null);
    loadedRef.current = null;
    load(id);
  }, [reset, load]);

  const ensureLoaded = useCallback((): boolean => {
    const { draft: d, blank: b } = live.current;
    if (loadedRef.current === d) return true;
    if (b) return false;
    const errs = loadSource(d);
    setErrors(errs);
    if (errs.length > 0) return false;
    setLoadedSrc(d);
    loadedRef.current = d;
    return true;
  }, [loadSource]);

  const copyDemo = useCallback((id: number) => {
    const d = DEMOS.find((x) => x.id === id);
    if (d) { leaveClean(d.source); setDraftState(d.source); setErrors([]); }
  }, [leaveClean]);

  return { custom, draft, errors, blank, clean, setDraft, select, ensureLoaded, copyDemo };
}
