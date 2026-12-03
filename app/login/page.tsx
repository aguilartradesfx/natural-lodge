'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { claveCorregida } from '@/lib/auth/clave';

/** Mensajes de Supabase Auth en palabras del equipo. */
function mensajeLogin(m: string): string {
  if (/invalid login credentials/i.test(m)) return 'El correo o la contraseña no coinciden. Ojo con las mayúsculas: la contraseña va tal cual te la pasaron.';
  if (/email not confirmed/i.test(m)) return 'Ese correo todavía no está confirmado. Pedile a quien administra el panel que te reenvíe la invitación.';
  if (/rate limit|too many/i.test(m)) return 'Demasiados intentos seguidos. Esperá un minuto y probá de nuevo.';
  if (/fetch|network/i.test(m)) return 'Sin conexión. Revisá el internet y probá de nuevo.';
  return m;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const correo = email.trim();
    let { error } = await supabase.auth.signInWithPassword({ email: correo, password });
    // Un espacio pegado al copiarla o un guion largo del autocorrector: se reintenta una vez corregida.
    const corregida = error && /invalid login credentials/i.test(error.message) ? claveCorregida(password) : null;
    if (corregida) ({ error } = await supabase.auth.signInWithPassword({ email: correo, password: corregida }));
    if (error) {
      setError(mensajeLogin(error.message));
      setLoading(false);
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-[#EFF0EA] px-4 py-10 text-[#141613] font-[family-name:var(--font-geist)]">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{ background: 'radial-gradient(760px 380px at 20% -10%, rgba(198,243,107,0.32), transparent 62%), radial-gradient(620px 360px at 100% 0%, rgba(18,58,42,0.07), transparent 60%)' }}
      />
      <div className="relative w-full max-w-[400px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-white shadow-[0_1px_2px_rgba(20,28,16,0.05),0_12px_32px_-18px_rgba(20,28,16,0.25)] ring-1 ring-black/[0.04]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/ave.png" alt="" width={48} height={48} className="h-12 w-12 object-contain" />
          </span>
          <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7C8176]">Natural Lodge · Caño Negro</p>
          <h1 className="mt-2 text-[34px] font-semibold leading-[1.05] tracking-[-0.04em]">Entrá al panel.</h1>
          <p className="mt-2 text-[14px] text-[#7C8176]">Contactos, bandeja, reservas y el asistente, en un solo lugar.</p>
        </div>

        <form
          onSubmit={handleLogin}
          className="rounded-[24px] border border-black/[0.04] bg-white p-6 shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)] sm:p-7"
        >
          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">Correo</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              inputMode="email"
              placeholder="nombre@canonegrolodge.com"
              className="min-h-12 w-full rounded-xl border border-[#E6E7E0] bg-white px-3.5 text-base text-[#141613] placeholder:text-[#A3A79C] focus:border-[#141613]/40 focus:outline-none focus:ring-2 focus:ring-[#141613]/10 sm:text-[15px]"
            />
          </label>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">Contraseña</span>
            <span className="relative block">
              <input
                type={verClave ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="min-h-12 w-full rounded-xl border border-[#E6E7E0] bg-white pl-3.5 pr-12 text-base text-[#141613] focus:border-[#141613]/40 focus:outline-none focus:ring-2 focus:ring-[#141613]/10 sm:text-[15px]"
              />
              <button
                type="button"
                onClick={() => setVerClave((v) => !v)}
                aria-label={verClave ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}
                className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-[#7C8176] hover:text-[#141613]"
              >
                {verClave ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
              </button>
            </span>
          </label>

          {error ? (
            <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#141613] text-[15px] font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>

        <p className="mt-5 text-center text-[12px] text-[#A3A79C]">¿No tenés acceso? Pedíselo a quien administra el panel.</p>
      </div>
    </main>
  );
}
