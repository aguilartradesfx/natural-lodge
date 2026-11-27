'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// Adonde llega quien abre la invitación al panel (o un enlace de "olvidé mi contraseña").
// Supabase manda la sesión en el fragmento de la URL (#access_token=…&refresh_token=…&type=invite)
// o, en el flujo PKCE, como ?code=. Con la sesión puesta, la persona elige su contraseña y entra.
// El login del panel es solo con contraseña: sin esta pantalla, una invitación no servía.

type Estado = 'cargando' | 'listo' | 'sin_enlace' | 'guardando';

export default function ActivarCuenta() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('cargando');
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const code = new URLSearchParams(window.location.search).get('code');
      const errorUrl = hash.get('error_description') ?? new URLSearchParams(window.location.search).get('error_description');
      if (errorUrl) {
        setError(/expired|invalid/i.test(errorUrl) ? 'El enlace venció o ya se usó. Pedí que te reenvíen la invitación.' : errorUrl);
        setEstado('sin_enlace');
        return;
      }
      if (hash.get('access_token') && hash.get('refresh_token')) {
        const { error } = await supabase.auth.setSession({ access_token: hash.get('access_token')!, refresh_token: hash.get('refresh_token')! });
        // El token no queda en el historial del navegador.
        window.history.replaceState(null, '', window.location.pathname);
        if (error) {
          setError('El enlace venció o ya se usó. Pedí que te reenvíen la invitación.');
          setEstado('sin_enlace');
          return;
        }
      } else if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        window.history.replaceState(null, '', window.location.pathname);
        if (error) {
          setError('El enlace venció o ya se usó. Pedí que te reenvíen la invitación.');
          setEstado('sin_enlace');
          return;
        }
      }
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        setEstado('sin_enlace');
        return;
      }
      setEmail(data.user.email ?? '');
      setEstado('listo');
    })();
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (clave.length < 8) return setError('La contraseña tiene que tener al menos 8 caracteres.');
    if (clave !== repetir) return setError('Las dos contraseñas no coinciden.');
    setEstado('guardando');
    const { error } = await createClient().auth.updateUser({ password: clave });
    if (error) {
      setError(/weak|short|characters/i.test(error.message) ? 'Esa contraseña es muy débil. Probá con una más larga.' : error.message);
      setEstado('listo');
      return;
    }
    router.push('/');
    router.refresh();
  }

  const campo =
    'w-full rounded-xl border border-[#E6E7E0] bg-white px-3.5 py-3 text-base text-[#141613] placeholder:text-[#A3A79C] focus:border-[#141613]/40 focus:outline-none focus:ring-2 focus:ring-[#141613]/10';

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-[#EFF0EA] px-4 py-10 text-[#141613]">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{ background: 'radial-gradient(900px 420px at 18% -8%, rgba(198,243,107,0.28), transparent 62%)' }}
      />
      <div className="relative w-full max-w-[400px]">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-[20px] bg-white shadow-[0_1px_2px_rgba(20,28,16,0.04),0_16px_40px_-24px_rgba(20,28,16,0.3)] ring-1 ring-black/[0.05]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/ave.png" alt="" className="h-11 w-11 object-contain" />
          </span>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7C8176]">Natural Lodge · Caño Negro</p>
          <h1 className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.04em]">Activá tu cuenta.</h1>
          <p className="mt-1.5 text-[14px] text-[#7C8176]">{email ? `Elegí la contraseña para ${email}.` : 'Elegí tu contraseña para entrar al panel.'}</p>
        </div>

        <div className="rounded-[24px] bg-white p-7 shadow-[0_1px_2px_rgba(20,28,16,0.04),0_24px_60px_-30px_rgba(20,28,16,0.25)] ring-1 ring-black/[0.04]">
          {estado === 'cargando' ? (
            <p className="flex items-center justify-center gap-2 py-6 text-[13px] text-[#7C8176]">
              <Loader2 className="h-4 w-4 animate-spin" /> Revisando tu invitación…
            </p>
          ) : estado === 'sin_enlace' ? (
            <div className="space-y-4 text-center">
              <p className="text-[14px] text-[#3D4238]">{error ?? 'Abrí esta página desde el enlace del correo de invitación.'}</p>
              <a href="/login" className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[#141613] text-sm font-medium text-white transition hover:bg-black">
                Ir a entrar
              </a>
            </div>
          ) : (
            <form onSubmit={guardar} className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">Contraseña nueva</span>
                <span className="relative block">
                  <input
                    type={ver ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={clave}
                    onChange={(e) => setClave(e.target.value)}
                    className={`${campo} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setVer((v) => !v)}
                    aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#7C8176] hover:bg-[#F6F7F2]"
                  >
                    {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">Repetila</span>
                <input type={ver ? 'text' : 'password'} autoComplete="new-password" required value={repetir} onChange={(e) => setRepetir(e.target.value)} className={campo} />
              </label>
              {error ? (
                <p role="alert" className="rounded-xl bg-[#FCEAE2] px-3 py-2 text-[13px] text-[#B03A0B]">
                  {error}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={estado === 'guardando'}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#141613] text-[15px] font-medium text-white transition hover:bg-black disabled:opacity-60"
              >
                {estado === 'guardando' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Guardar y entrar
              </button>
              <p className="text-center text-[12px] text-[#A3A79C]">Mínimo 8 caracteres.</p>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
