// LOGO PLACEHOLDER DUY NHẤT — muốn thay logo, chỉ sửa đúng file này.
export default function Logo({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Logo">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f58bb3" />
          <stop offset="1" stopColor="#e2477f" />
        </linearGradient>
      </defs>
      <g stroke="#c9a68a" strokeWidth="3" strokeLinecap="round">
        {[16, 28, 40, 52].map((p) => (
          <g key={p}>
            <path d={`M${p} 4v8M${p} 52v8`} />
            <path d={`M4 ${p}h8M52 ${p}h8`} />
          </g>
        ))}
      </g>
      <rect x="12" y="12" width="40" height="40" rx="9" fill="url(#logo-g)" />
      <text x="32" y="37" textAnchor="middle" fontSize="12" fontWeight="800" fontFamily="Nunito, sans-serif" fill="#1a0710">LOGO</text>
    </svg>
  )
}
