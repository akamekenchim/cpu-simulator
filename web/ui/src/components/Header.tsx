import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ProjectorIcon } from './icons'
import Logo from './Logo'
import './Header.css'

const KEY = 'projector-mode'

export default function Header({ children }: { children?: ReactNode }) {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) === 'on')
  useEffect(() => {
    document.documentElement.dataset.projector = on ? 'on' : 'off'
    localStorage.setItem(KEY, on ? 'on' : 'off')
  }, [on])
  return (
    <header className="app-header">
      <div className="app-header__stars" aria-hidden="true" />
      <Logo />
      <div className="app-header__title">
        <h1>CPU Mini x86</h1>
        <p>Mô phỏng CPU cho học sinh</p>
      </div>
      <div className="app-header__slot">
        {children}
        <button className="app-header__proj" aria-pressed={on} aria-label="Chế độ máy chiếu"
          title="Chế độ máy chiếu: chữ to, tương phản cao" onClick={() => setOn(!on)}>
          <ProjectorIcon />
        </button>
      </div>
    </header>
  )
}
