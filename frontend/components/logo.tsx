import { useId } from "react";

/**
 * Logo propio de SmartEnergy ML.
 * Símbolo: un rayo (energía eléctrica) sobre un nodo de análisis con puntos
 * de datos (análisis inteligente). SVG vectorial, degradado naranja de marca,
 * igual en tema claro y oscuro. Debe coincidir con scripts/gen-icons.mjs.
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="1" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill={`url(#${id})`} />
      <path d="M17.5 7 L10 17.5 h4.2 L13.5 25 L22 13.8 h-4.6 Z" fill="#fff" />
      <circle cx="7" cy="9" r="1.3" fill="#fff" opacity="0.7" />
      <circle cx="25" cy="22" r="1.3" fill="#fff" opacity="0.7" />
      <circle cx="24.5" cy="8.5" r="1" fill="#fff" opacity="0.6" />
    </svg>
  );
}
