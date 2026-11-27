import Link from 'next/link';
import { Check } from 'lucide-react';
import { PROXIMAMENTE, SECCIONES_MENU } from '@/components/panel/navegacion';
import { BOTON_OSCURO, ChipPronto } from '@/components/panel/disenio';

// Pestañas que todavía no existen: se ven en el menú para que el equipo sepa lo que viene.

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: PROXIMAMENTE[slug]?.titulo ?? 'Próximamente' };
}

export default async function Proximamente({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = PROXIMAMENTE[slug];
  const item = SECCIONES_MENU.flatMap((s) => s.items).find((i) => i.ruta === `pronto/${slug}`);
  if (!p || !item) {
    return (
      <div className="rounded-[20px] bg-white p-6 text-center text-sm text-[#7C8176] ring-1 ring-black/[0.04]">
        Esta sección no existe.{' '}
        <Link href="/" className="font-medium text-[#4A6B17] hover:underline">
          Ir al inicio
        </Link>
      </div>
    );
  }
  const Icono = item.icono;
  return (
    <div className="mx-auto max-w-xl lg:max-w-3xl lg:pt-10">
      <div className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] pb-5 lg:rounded-[28px] lg:border-black/[0.04] lg:p-12 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_24px_60px_-30px_rgba(20,28,16,0.25)]">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-[13px] bg-[#123A2A] text-[#C6F36B] lg:h-14 lg:w-14 lg:rounded-2xl">
            <Icono className="h-5 w-5 lg:h-6 lg:w-6" aria-hidden />
          </span>
          <ChipPronto />
        </div>
        <h1 className="mt-5 break-words text-[27px] font-semibold leading-[1.14] tracking-[-0.045em] text-[#141613] lg:mt-6 lg:text-[40px] lg:leading-[1.05] lg:tracking-[-0.04em]">
          {p.titulo}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-[#7C8176] lg:mt-3 lg:text-[17px]">{p.bajada}</p>
        <ul className="mt-4 divide-y divide-[#E9ECE3] border-t border-[#E9ECE3] lg:mt-8 lg:space-y-3 lg:divide-y-0 lg:border-t-0">
          {p.puntos.map((t) => (
            <li key={t} className="flex items-start gap-2.5 py-3 text-[13.5px] leading-snug text-[#151914] lg:py-0 lg:text-[15px] lg:text-[#3D4238]">
              <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#EEF8D6] text-[#4A6B17]">
                <Check className="h-3 w-3" aria-hidden />
              </span>
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[12px] text-[#7C8176] lg:mt-10 lg:text-[13px]">Estamos construyéndola. Mientras tanto, todo lo de clientes vive en el CRM.</p>
        <Link href="/" className={`mt-4 w-full lg:w-auto ${BOTON_OSCURO}`}>
          Volver al inicio
        </Link>
      </div>
    </div>
  );
}
