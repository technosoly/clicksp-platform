/**
 * Colored app marks for the Contact page (inline SVG, nothing loaded from
 * another site). `id` keeps gradient ids unique when a logo appears twice.
 */
type LogoProps = { className?: string };

export function WhatsAppLogo({ className = "size-6" }: LogoProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3Z" fill="#25D366" />
      <path
        d="M11.3 9.2c.3 0 .6 0 .8.6l1.1 2.6c.1.3.1.5-.1.8l-.7.9c-.2.2-.2.5 0 .8a9.4 9.4 0 0 0 4.6 4.1c.3.1.6.1.8-.1l1-1.2c.2-.3.5-.3.8-.2l2.6 1.2c.3.2.5.3.5.5 0 .9-.4 2.2-1.9 2.8-1.2.5-2.6.6-6-1A13 13 0 0 1 9.6 15a5.5 5.5 0 0 1-1-3.9c.3-1.3 1.3-1.9 1.7-1.9h1Z"
        fill="#fff"
      />
    </svg>
  );
}

export function InstagramLogo({ className = "size-6", id = "ig" }: LogoProps & { id?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-a`} cx="0.3" cy="1.07" r="1.3">
          <stop offset="0" stopColor="#FFDD55" />
          <stop offset="0.1" stopColor="#FFDD55" />
          <stop offset="0.5" stopColor="#FF543E" />
          <stop offset="1" stopColor="#C837AB" />
        </radialGradient>
        <radialGradient id={`${id}-b`} cx="-0.17" cy="0.07" r="0.6">
          <stop offset="0" stopColor="#3771C8" />
          <stop offset="0.13" stopColor="#3771C8" />
          <stop offset="1" stopColor="#6600FF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill={`url(#${id}-a)`} />
      <rect x="2" y="2" width="28" height="28" rx="8" fill={`url(#${id}-b)`} />
      <rect x="8" y="8" width="16" height="16" rx="5" fill="none" stroke="#fff" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="3.9" fill="none" stroke="#fff" strokeWidth="2.2" />
      <circle cx="21" cy="11" r="1.3" fill="#fff" />
    </svg>
  );
}

export function GoogleMapsLogo({ className = "size-6", id = "gm" }: LogoProps & { id?: string }) {
  const pin = "M16 2.5a9.5 9.5 0 0 0-9.5 9.5c0 7.1 9.5 17.5 9.5 17.5s9.5-10.4 9.5-17.5A9.5 9.5 0 0 0 16 2.5Z";
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <clipPath id={`${id}-pin`}>
          <path d={pin} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-pin)`}>
        <rect x="0" y="0" width="32" height="32" fill="#34A853" />
        <path d="M0 0h32v8L0 26Z" fill="#4285F4" />
        <path d="M16 0h16v14L18 6Z" fill="#EA4335" />
        <path d="M32 14 6 30h26Z" fill="#FBBC04" />
      </g>
      <circle cx="16" cy="12" r="3.6" fill="#fff" />
    </svg>
  );
}

/** Official Balad and Neshan logos supplied by the owner, served from public/brand/maps. */
export function BaladLogo({ className = "size-6" }: LogoProps) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny local icon, no optimizer needed
  return <img src="/brand/maps/balad.png" alt="" width={128} height={128} className={`${className} rounded-lg object-contain`} loading="lazy" decoding="async" />;
}

export function NeshanLogo({ className = "size-6" }: LogoProps) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny local icon, no optimizer needed
  return <img src="/brand/maps/neshan.png" alt="" width={128} height={128} className={`${className} object-contain`} loading="lazy" decoding="async" />;
}
