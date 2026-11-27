import { Marca } from './GuideUI';

/**
 * Reproducciones de las pantallas del asistente, con las mismas clases y colores que
 * el panel. Cada anotación envuelve al elemento que señala.
 */

function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${on ? 'justify-end bg-[#C6F36B]' : 'justify-start bg-white/20'}`}>
      <span className="h-5 w-5 rounded-full bg-white shadow" />
    </span>
  );
}

/* ── Pantalla Agentes (/bot) ─────────────────────────────────── */
export function PantallaAgentes() {
  return (
    <div className="grid min-w-[680px] grid-cols-[minmax(0,1fr)_260px] items-start gap-5">
      <div className="rounded-[20px] bg-white p-5 shadow-[0_1px_2px_rgba(20,28,16,0.04)]">
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-semibold text-[#141613]">Qué sabe y cómo habla cada agente</p>
          <Marca n={3} lado="arriba" radio={999}>
            <span className="inline-flex gap-0.5 rounded-full bg-[#F4F5EF] p-1 text-[12px]">
              <span className="rounded-full bg-[#141613] px-3 py-1 text-white">Ventas</span>
              <span className="px-3 py-1 text-[#7C8176]">Soporte</span>
              <span className="px-3 py-1 text-[#7C8176]">Evento</span>
            </span>
          </Marca>
        </div>
        <div className="mt-6">
          <Marca n={4} lado="izquierda" radio={12}>
            <div className="whitespace-pre-wrap rounded-xl border border-[#E6E7E0] px-4 py-3 font-mono text-[11.5px] leading-[1.7] text-[#3D4238]">
              {`Eres María, asesora de reservas de Natural Lodge Caño Negro…
- Dirígete siempre al huésped de "usted".
- Mensajes cortos. 2-4 oraciones.`}
            </div>
          </Marca>
        </div>
        <div className="mt-7 flex items-center justify-end gap-2">
          <Marca n={5} lado="izquierda" radio={999}>
            <span className="inline-flex rounded-full px-3.5 py-2 text-[12px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08]">Historial (3)</span>
          </Marca>
          <span className="inline-flex rounded-full bg-[#141613] px-4 py-2 text-[12px] font-medium text-white">Guardar cambios</span>
        </div>
      </div>

      <div className="rounded-[20px] bg-[#123A2A] p-5 text-white">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C0D2C7]">Estado del asistente</p>
            <p className="mt-1 text-[22px] font-semibold">Encendido</p>
          </div>
          <Marca n={1} lado="abajo" radio={999}>
            <Switch on />
          </Marca>
        </div>
        <div className="mt-6 space-y-3 rounded-2xl bg-white/[0.06] p-3">
          {[
            ['WhatsApp', true],
            ['Instagram', false],
            ['Messenger', false],
          ].map(([n, on], i) =>
            i === 0 ? (
              <Marca key={String(n)} n={2} lado="izquierda" radio={10}>
                <div className="flex items-center justify-between text-[13px]">
                  {n}
                  <Switch on={Boolean(on)} />
                </div>
              </Marca>
            ) : (
              <div key={String(n)} className="flex items-center justify-between text-[13px]">
                {n}
                <Switch on={Boolean(on)} />
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Pantalla Probar (/bot/probar) ───────────────────────────── */
export function PantallaProbar() {
  return (
    <div className="grid min-w-[640px] grid-cols-[minmax(0,1fr)_240px] items-start gap-5">
      <div className="space-y-3 rounded-[20px] bg-[#F4F5EF] p-4">
        <div className="flex justify-end">
          <span className="max-w-[80%] rounded-2xl rounded-br-md bg-[#141613] px-3 py-2 text-[12.5px] text-white">Hi! Is the restaurant open tonight?</span>
        </div>
        <div className="flex justify-start">
          <Marca n={1} lado="derecha" radio={14}>
            <div className="max-w-[300px] rounded-2xl rounded-bl-md bg-white px-3 py-2 text-[12.5px] text-[#141613]">
              <span className="mb-1 flex gap-1">
                <span className="rounded-full bg-[#F0F1EC] px-2 text-[10px] text-[#7C8176]">Ventas</span>
                <span className="rounded-full bg-[#FDF1DC] px-2 text-[10px] text-[#8A5300]">Pasa al equipo</span>
              </span>
              I&apos;d rather confirm tonight&apos;s hours with our team so I don&apos;t give you wrong info.
            </div>
          </Marca>
        </div>
      </div>
      <Marca n={2} lado="izquierda" radio={20}>
        <div className="rounded-[20px] bg-white p-4 text-[12px] text-[#3D4238]">
          <p className="text-[13px] font-semibold text-[#141613]">Qué haría el asistente</p>
          <p className="mt-2">Agente: Ventas</p>
          <p>Idioma: Inglés</p>
          <p>Al equipo: sí, avisaría y dejaría una tarea</p>
        </div>
      </Marca>
    </div>
  );
}
