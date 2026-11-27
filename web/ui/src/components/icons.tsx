import type { ReactNode, SVGProps } from 'react'

function Icon({ children, ...p }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
      {children}
    </svg>
  )
}
type P = SVGProps<SVGSVGElement>
export const PlayIcon = (p: P) => <Icon {...p}><path d="M7 4l13 8-13 8z" fill="currentColor" /></Icon>
export const PauseIcon = (p: P) => <Icon {...p}><path d="M8 5v14M16 5v14" strokeWidth="3.5" /></Icon>
export const StepIcon = (p: P) => <Icon {...p}><path d="M5 4l10 8-10 8z" fill="currentColor" /><path d="M19 5v14" strokeWidth="3" /></Icon>
export const ResetIcon = (p: P) => <Icon {...p}><path d="M4 12a8 8 0 1 0 3-6.2" /><path d="M4 3v5h5" /></Icon>
export const ChipIcon = (p: P) => <Icon {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></Icon>
export const MemoryIcon = (p: P) => <Icon {...p}><rect x="3" y="7" width="18" height="10" rx="2" /><path d="M7 11v2M11 11v2M15 11v2M7 17v3M12 17v3M17 17v3" /></Icon>
export const StackIcon = (p: P) => <Icon {...p}><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></Icon>
export const FlagIcon = (p: P) => <Icon {...p}><path d="M5 21V4M5 4h12l-2 4 2 4H5" /></Icon>
export const ProjectorIcon = (p: P) => <Icon {...p}><rect x="2" y="7" width="20" height="10" rx="3" /><circle cx="15" cy="12" r="3" /><path d="M6 17v2M18 17v2M6 11h3" /></Icon>
