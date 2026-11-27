'use client';

import { createClient } from '@/lib/supabase/client';

// Una cuenta con sesión que no es del equipo (lib/crm/acceso.ts) llega acá.

export default function SinAcceso() {
  function salir() {
    createClient()
      .auth.signOut()
      .finally(() => {
        window.location.href = '/login';
      });
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#EFF0EA] px-4 text-[#141613]">
      <div className="w-full max-w-[400px] rounded-[24px] bg-white p-8 text-center shadow-[0_1px_2px_rgba(20,28,16,0.04),0_24px_60px_-30px_rgba(20,28,16,0.25)] ring-1 ring-black/[0.04]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/ave.png" alt="" className="mx-auto mb-4 h-12 w-12 object-contain" />
        <h1 className="text-[24px] font-semibold tracking-[-0.03em]">Tu cuenta no tiene acceso al panel.</h1>
        <p className="mt-2 text-[14px] text-[#7C8176]">Pedile a quien administra el panel de Natural Lodge que te agregue al equipo desde Usuarios.</p>
        <button
          type="button"
          onClick={salir}
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-[#141613] text-sm font-medium text-white transition hover:bg-black"
        >
          Salir
        </button>
      </div>
    </main>
  );
}
