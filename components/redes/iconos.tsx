import { MessageCircle, Store, type LucideIcon } from 'lucide-react';

// Íconos de cada red. lucide-react 1.x ya no trae logos de marcas: Instagram y Facebook van
// dibujados con el mismo trazo que el resto de los íconos del panel.

export type IconoRed = (p: { className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }) => React.ReactElement;

export function IconoInstagram({ className = 'h-4 w-4', strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect width="20" height="20" x="2" y="2" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <path d="M17.5 6.5h.01" />
    </svg>
  );
}

export function IconoFacebook({ className = 'h-4 w-4', strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

function deLucide(Icono: LucideIcon): IconoRed {
  const C = ({ className = 'h-4 w-4', strokeWidth = 2 }: { className?: string; strokeWidth?: number }) => <Icono className={className} strokeWidth={strokeWidth} aria-hidden />;
  return C;
}

export const IconoWhatsApp = deLucide(MessageCircle);
export const IconoGoogle = deLucide(Store);
