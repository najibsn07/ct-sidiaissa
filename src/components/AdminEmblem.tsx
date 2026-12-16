interface AdminEmblemProps {
  logoDataUrl?: string;
  size?: number;
  className?: string;
}

export function AdminEmblem({ logoDataUrl, size = 40, className = '' }: AdminEmblemProps) {
  if (logoDataUrl) {
    return (
      <img
        src={logoDataUrl}
        alt="Emblème de l'administration"
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className={`object-contain rounded bg-white p-0.5 border border-white/20 ${className}`}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Emblème entrepôt et fournitures administratives"
    >
      <rect width="48" height="48" rx="8" fill="#2563A6" />
      <rect x="2" y="2" width="44" height="44" rx="6.5" stroke="#EAF2F8" strokeOpacity="0.28" strokeWidth="1.5" />
      {/* Roof / Warehouse Pediment */}
      <path d="M9 19L24 10L39 19H9Z" fill="#EAF2F8" />
      {/* Columns / Archive Shelves */}
      <rect x="12" y="21" width="24" height="17" rx="1.5" fill="#17365D" stroke="#EAF2F8" strokeWidth="1.2" />
      <line x1="12" y1="27" x2="36" y2="27" stroke="#EAF2F8" strokeOpacity="0.7" strokeWidth="1.2" />
      <line x1="12" y1="32.5" x2="36" y2="32.5" stroke="#EAF2F8" strokeOpacity="0.7" strokeWidth="1.2" />
      {/* Supply boxes on shelves */}
      <rect x="15" y="22.5" width="5" height="3.5" rx="0.5" fill="#F2994A" />
      <rect x="22" y="22.5" width="6" height="3.5" rx="0.5" fill="#EAF2F8" />
      <rect x="29.5" y="22.5" width="4" height="3.5" rx="0.5" fill="#219653" />
      <rect x="15" y="28.2" width="7" height="3.2" rx="0.5" fill="#EAF2F8" />
      <rect x="24" y="28.2" width="9" height="3.2" rx="0.5" fill="#2563A6" stroke="#EAF2F8" strokeWidth="0.8" />
      {/* Ledger / Pen */}
      <rect x="15" y="34" width="18" height="2.4" rx="0.5" fill="#EAF2F8" fillOpacity="0.85" />
    </svg>
  );
}
