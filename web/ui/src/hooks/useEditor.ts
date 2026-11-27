// Shared state of the "✎ Tự viết ASM" mode, used by ControlBar (dropdown, run buttons) and
// CodePanel (in-place editor). Each component only receives props.
//
// Model: `custom` = the dropdown is on "Tự viết ASM". The draft is assembled lazily: Step / Run /
// Run-to-end / Reset call ensureLoaded(), which loads the draft into the engine when it differs
// from what is currently loaded (or when the loaded program is not the custom one).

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
  const { pause, load, loadSource } = cpu;
  const isCustomLoaded = cpu.program.id === CUSTOM_PROGRAM_ID;
  const clean = custom && isCustomLoaded && loadedSrc === draft;
  const blank = draft.trim() === '';

  // Latest values for ensureLoaded, which handlers call right after a state change.
  const live = useRef({ draft, clean, blank });
  useEffect(() => { live.current = { draft, clean, blank }; });

  const setDraft = useCallback((src: string) => { setDraftState(src); setErrors([]); }, []);

  const select = useCallback((id: number) => {
    setErrors([]);
    if (id === CUSTOM_PROGRAM_ID) { pause(); setCustom(true); return; }
    setCustom(false);
    setLoadedSrc(null);
    loadedRef.current = null;
    load(id);
  }, [pause, load]);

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
    if (d) { setDraftState(d.source); setErrors([]); }
  }, []);

  return { custom, draft, errors, blank, clean, setDraft, select, ensureLoaded, copyDemo };
}
