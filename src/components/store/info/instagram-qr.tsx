import QRCode from "qrcode";
import { InstagramLogo } from "./brand-logos";

/**
 * QR code drawn on the server as inline SVG (no image service, no foreign
 * network): round dots, rounded finder squares and the Instagram logo in the
 * middle. High error correction keeps it scannable under the logo.
 */
export function InstagramQr({ url, label, className = "size-36" }: { url: string; label: string; className?: string }) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "H" });
  const n = qr.modules.size;
  const quiet = 2;
  const box = n + quiet * 2;
  const logo = Math.round(n * 0.24) | 1; // odd, so the logo sits on the center
  const logoStart = (n - logo) / 2;
  const inFinder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const inLogo = (r: number, c: number) => r >= logoStart - 1 && r < logoStart + logo + 1 && c >= logoStart - 1 && c < logoStart + logo + 1;

  const dots: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c) || inFinder(r, c) || inLogo(r, c)) continue;
      const x = c + quiet + 0.5;
      const y = r + quiet + 0.5;
      dots.push(`M${x - 0.42} ${y}a.42.42 0 1 0 .84 0a.42.42 0 1 0-.84 0`);
    }
  }
  const finders = [
    { x: quiet, y: quiet },
    { x: n - 7 + quiet, y: quiet },
    { x: quiet, y: n - 7 + quiet },
  ];

  return (
    <svg viewBox={`0 0 ${box} ${box}`} className={className} role="img" aria-label={label}>
      <defs>
        <linearGradient id="ig-qr-ink" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#F58529" />
          <stop offset="0.45" stopColor="#DD2A7B" />
          <stop offset="1" stopColor="#515BD4" />
        </linearGradient>
      </defs>
      <rect width={box} height={box} rx={3} fill="#fff" />
      <path d={dots.join("")} fill="url(#ig-qr-ink)" />
      {finders.map(({ x, y }) => (
        <g key={`${x}-${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={2} fill="none" stroke="url(#ig-qr-ink)" strokeWidth={1} />
          <rect x={x + 2} y={y + 2} width={3} height={3} rx={1} fill="url(#ig-qr-ink)" />
        </g>
      ))}
      <svg x={logoStart + quiet} y={logoStart + quiet} width={logo} height={logo} viewBox="0 0 32 32">
        <rect x="0" y="0" width="32" height="32" rx="9" fill="#fff" />
        <InstagramLogo id="ig-qr-logo" className="" />
      </svg>
    </svg>
  );
}
