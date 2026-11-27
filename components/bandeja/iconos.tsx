import type { SVGProps } from 'react';
import { Mail, MessageSquare, MessageSquareText, type LucideIcon } from 'lucide-react';
import type { CanalBandeja } from '@/lib/bandeja/tipos';

// Íconos de las redes (lucide-react 1.x ya no trae marcas). Trazos al estilo de lucide,
// tomados de Tabler Icons (MIT), para que se vean del mismo grosor que el resto del panel.

type PropsIcono = SVGProps<SVGSVGElement> & { strokeWidth?: number | string };

function Base({ children, strokeWidth = 2, className, ...resto }: PropsIcono & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
      {...resto}
    >
      {children}
    </svg>
  );
}

export function IconoWhatsapp(p: PropsIcono) {
  return (
    <Base {...p}>
      <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
      <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
    </Base>
  );
}

export function IconoInstagram(p: PropsIcono) {
  return (
    <Base {...p}>
      <path d="M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0" />
      <path d="M16.5 7.5v.01" />
    </Base>
  );
}

export function IconoMessenger(p: PropsIcono) {
  return (
    <Base {...p}>
      <path d="M3 20l1.3-3.9a9 8 0 1 1 3.4 2.9L3 20" />
      <path d="M8 13l3-2l2 2l3-2" />
    </Base>
  );
}

export function IconoFacebook(p: PropsIcono) {
  return (
    <Base {...p}>
      <path d="M7 10v4h3v7h4v-7h3l1-4h-4V8a1 1 0 0 1 1-1h3V3h-3a5 5 0 0 0-5 5v2H7" />
    </Base>
  );
}

export function IconoGoogle(p: PropsIcono) {
  return (
    <Base {...p}>
      <path d="M20.945 11a9 9 0 1 1-3.284-5.997l-2.655 2.392a5.5 5.5 0 1 0 2.119 6.605h-4.125v-3h7.945z" />
    </Base>
  );
}

type Icono = LucideIcon | ((p: PropsIcono) => React.JSX.Element);

export const CANAL: Record<CanalBandeja | 'comentario', { label: string; Icono: Icono; tinte: string }> = {
  whatsapp: { label: 'WhatsApp', Icono: IconoWhatsapp, tinte: 'text-[#1F9D55]' },
  instagram: { label: 'Instagram', Icono: IconoInstagram, tinte: 'text-[#C13584]' },
  messenger: { label: 'Messenger', Icono: IconoMessenger, tinte: 'text-[#1877F2]' },
  correo: { label: 'Correo', Icono: Mail, tinte: 'text-[#8A5300]' },
  sms: { label: 'SMS', Icono: MessageSquare, tinte: 'text-[#7C8176]' },
  comentario: { label: 'Comentario', Icono: MessageSquareText, tinte: 'text-[#7C8176]' },
};

export function IconoCanal({ canal, className = 'h-3.5 w-3.5', color = false }: { canal: string; className?: string; color?: boolean }) {
  const meta = CANAL[canal as keyof typeof CANAL] ?? CANAL.sms;
  const I = meta.Icono;
  return <I className={`${className} ${color ? meta.tinte : ''}`} aria-hidden />;
}
