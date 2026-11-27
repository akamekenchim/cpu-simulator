import type { ReactNode } from 'react'
import './Panel.css'

interface PanelProps {
  title?: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  gridArea?: string
}

export default function Panel({ title, subtitle, actions, children, className = '', gridArea }: PanelProps) {
  return (
    <section className={`panel ${className}`} style={gridArea ? { gridArea } : undefined}>
      <i className="panel__corner panel__corner--tl" aria-hidden="true" />
      <i className="panel__corner panel__corner--tr" aria-hidden="true" />
      <i className="panel__corner panel__corner--bl" aria-hidden="true" />
      <i className="panel__corner panel__corner--br" aria-hidden="true" />
      {title && <header className="panel__head">
        <div>
          <h2 className="panel__title"><span>◈</span>{title}<span>◈</span></h2>
          {subtitle && <p className="panel__sub">{subtitle}</p>}
        </div>
        {actions && <div className="panel__actions">{actions}</div>}
      </header>}
      <div className="panel__body">{children}</div>
    </section>
  )
}
