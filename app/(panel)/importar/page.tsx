import type { Metadata } from 'next';
import { Copy, Mail, ShieldCheck, Tags } from 'lucide-react';
import { requirePanel } from '@/lib/crm/panel';
import { Importador } from '@/components/import/Importador';
import { EncabezadoEscritorio, EncabezadoMovil, M_DESTACADA, TARJETA_OSCURA } from '@/components/panel/disenio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Importar prospectos' };

const PASOS = [
  { icono: ShieldCheck, titulo: 'Nada se crea sin confirmar', texto: 'Primero ves un resumen del archivo y los contactos que trae.' },
  { icono: Copy, titulo: 'Los que ya existen no se tocan', texto: 'Se revisa por correo, teléfono y nombre + empresa. Quedan en una bandeja para decidir.' },
  { icono: Tags, titulo: 'Agencia, etiquetas y pipeline', texto: 'Cada contacto nuevo entra como agencia, con sus etiquetas, una nota y una oportunidad en «Prospecto nuevo».' },
  { icono: Mail, titulo: 'Correos solo si lo pedís', texto: 'La secuencia de prospección arranca solo para contactos nuevos con correo y con la casilla marcada.' },
];

// Importador de prospectos B2B (CSV o Excel) al CRM propio.
export default async function ImportarPage() {
  await requirePanel();
  return (
    <div>
      <EncabezadoEscritorio
        sobretitulo="CRM · Agencias"
        titulo="Importar prospectos"
        bajada="Subí el archivo de prospectos (CSV o Excel). Ves un resumen y confirmás antes de crear nada en el CRM."
      />
      <EncabezadoMovil sobretitulo="CRM · Agencias" titulo="Importar prospectos" bajada="CSV o Excel. Ves un resumen y confirmás antes de crear nada." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
        <Importador />

        <aside aria-label="Cómo funciona" className={`${M_DESTACADA} ${TARJETA_OSCURA} lg:sticky lg:top-24 lg:p-6`}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C6F36B] lg:text-[11px]">Cómo funciona</p>
          <ul className="mt-4 space-y-4">
            {PASOS.map((p) => (
              <li key={p.titulo} className="flex gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-[#C6F36B]">
                  <p.icono className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-white">{p.titulo}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-relaxed text-white/65">{p.texto}</span>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
