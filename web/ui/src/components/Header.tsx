import type { ReactNode } from 'react'
import Logo from './Logo'
import './Header.css'

export default function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="app-header">
      <div className="app-header__stars" aria-hidden="true" />
      <Logo />
      <div className="app-header__title">
        <h1>CPU Mini x86</h1>
        <p>Mô phỏng CPU cho học sinh</p>
      </div>
      <div className="app-header__slot">{children}</div>
    </header>
  )
}
