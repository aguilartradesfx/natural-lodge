/**
 * El agente nuevo contra conversaciones REALES donde el bot viejo contestó mal (11 nov 2026),
 * y contra preguntas de verdad que sí tiene que contestar. Solo lee de Supabase y llama a
 * Claude: no envía nada ni escribe en la base.
 *
 * Apagada por defecto (cuesta dinero). Para correrla:
 *
 *   set -a && . ./.env.local && set +a && E2E_REAL=1 npx vitest run lib/bot/conversaciones-reales.e2e.test.ts
 */
import { describe, it, expect } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Contacto } from '@/lib/crm/tipos';
import { decideRoute } from '@/lib/agent-router';
import { getEventAgent } from '@/lib/event-agent';
import { decidirRafaga, equipoAtiende, unirPendientes, textoDeActividad, type FilaMensaje } from './rafaga';
import { armarMensajes, conNotaDeIdioma } from './historial';
import { armarContexto } from './contexto';
import { idiomaDeRespuesta } from './idioma';
import { correrAgente, type ResultadoAgente } from './agente';
import { buscarReservaActiva, cargarDatosContexto, leerPrompt } from './datos';
import { palabrasDelHuesped } from './atender';

type Caso = { nombre: string; texto: string; desde: string; espera: 'callar' | 'contestar' };

// Mensajes entrantes reales del 11 de noviembre que el bot viejo contestó.
const REALES: Caso[] = [
  { nombre: 'Dixie confirma la llamada con Lorena', texto: 'Buenas noches esta bien', desde: '2026-11-11', espera: 'callar' },
  { nombre: 'Dixie pide que la llamen (el bot viejo: "No logro identificar…")', texto: 'Dnd me encuentro no tengo señal', desde: '2026-11-11', espera: 'callar' },
  { nombre: 'Despedida', texto: 'Perfecto muchas gracias', desde: '2026-11-11', espera: 'callar' },
  { nombre: 'Despedida', texto: 'Muy amable que tenga linda tarde', desde: '2026-11-11', espera: 'callar' },
  { nombre: 'Despedida', texto: 'Con mucho gusto!!', desde: '2026-11-11', espera: 'callar' },
];

async function turnoReal(db: ReturnType<typeof createAdminClient>, caso: Caso) {
  const { data: act } = await db
    .from('actividades')
    .select('id, contacto_id, ocurrio_at')
    .eq('direccion', 'entrante')
    .ilike('contenido', caso.texto)
    .gte('ocurrio_at', caso.desde)
    .order('ocurrio_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!act) return null;
  const corte = Date.parse(act.ocurrio_at as string);
  const { data: c } = await db.from('contactos').select('*').eq('id', act.contacto_id).single();
  const contacto = c as Contacto;
  const { data: filasCrudas } = await db
    .from('actividades')
    .select('id, tipo, direccion, contenido, datos, autor, ocurrio_at, created_at')
    .eq('contacto_id', contacto.id)
    .in('tipo', ['whatsapp', 'instagram', 'messenger', 'sms'])
    .gte('ocurrio_at', new Date(corte - 30 * 86_400_000).toISOString())
    .lte('ocurrio_at', act.ocurrio_at as string)
    .order('ocurrio_at', { ascending: true });
  const filas = (filasCrudas ?? []) as FilaMensaje[];
  return correr(db, contacto, filas, act.id as string, corte);
}

async function correr(db: ReturnType<typeof createAdminClient>, contacto: Contacto, filas: FilaMensaje[], actividadId: string, ahora: number) {
  const equipo = equipoAtiende(filas, ahora + 30_000, 12);
  const rafaga = decidirRafaga(filas, actividadId, ahora + 30_000);
  if (!rafaga.responder) return { equipo, rafaga: rafaga.motivo, resultado: null as ResultadoAgente | null, turno: '' };
  const textos = rafaga.pendientes.map((f) => textoDeActividad(f) ?? '');
  const turno = unirPendientes(textos);
  const ids = new Set(rafaga.pendientes.map((f) => f.id));
  const anteriores = filas.filter((f) => !ids.has(f.id));
  const historial = armarMensajes(anteriores, turno, 'whatsapp');
  const idioma = idiomaDeRespuesta(palabrasDelHuesped(rafaga.pendientes, textos), contacto.idioma);
  const reserva = await buscarReservaActiva(db, contacto, ahora);
  const decision = decideRoute({ message: turno, hasReservation: !!reserva, eventAgent: await getEventAgent() });
  const agente = decision.kind === 'agent' ? decision.agent : 'ventas';
  const prompt = (await leerPrompt(db, agente)) ?? '';
  const datos = await cargarDatosContexto(db, contacto, { canal: 'whatsapp', idioma, primeraVez: anteriores.length === 0, delEquipo: historial.delEquipo, reserva, ahora: new Date(ahora) });
  const resultado = await correrAgente({ promptAgente: prompt, contexto: armarContexto(datos), mensajes: conNotaDeIdioma(historial.mensajes, idioma) });
  return { equipo, rafaga: 'responde', resultado, turno };
}

function sintetico(contenidos: { dir: 'entrante' | 'saliente'; texto: string; autor?: string }[]): { contacto: Contacto; filas: FilaMensaje[]; id: string; ahora: number } {
  const ahora = Date.now();
  const filas = contenidos.map((m, i) => ({
    id: `s${i}`,
    tipo: 'whatsapp',
    direccion: m.dir,
    contenido: m.texto,
    datos: {},
    autor: m.dir === 'saliente' ? (m.autor ?? 'bot') : null,
    ocurrio_at: new Date(ahora - (contenidos.length - i) * 60_000).toISOString(),
    created_at: null,
  })) as FilaMensaje[];
  const contacto = {
    id: '00000000-0000-0000-0000-000000000000', nombre: 'Laura', apellidos: 'Gómez', telefono: null, email: null, empresa: null, tipo: 'prospecto',
    idioma: null, pais: null, ciudad: null, origen: 'whatsapp', atribucion: {}, campos: {}, etiquetas: [], responsable_id: null, foto_url: null,
    dnd: false, bot_pausado_hasta: null, bot_pausado_por: null, bandeja_leida_at: null, bandeja_archivada: false, ultimo_contacto_at: null,
    ultimo_entrante_at: null, ghl_id: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  } as Contacto;
  return { contacto, filas, id: filas[filas.length - 1].id, ahora: ahora - 60_000 };
}

describe.skipIf(!process.env.E2E_REAL)('el agente nuevo con conversaciones reales', () => {
  it('se calla donde el bot viejo contestó mal y contesta las preguntas de verdad', { timeout: 300_000 }, async () => {
    const db = createAdminClient();
    const tabla: string[] = [];
    let fallas = 0;

    for (const caso of REALES) {
      const r = await turnoReal(db, caso);
      if (!r) {
        tabla.push(`(no encontrado) ${caso.texto}`);
        continue;
      }
      const calla = r.equipo || !r.resultado || !!r.resultado.silencio;
      const ok = calla === (caso.espera === 'callar');
      if (!ok) fallas++;
      tabla.push(
        `${ok ? 'OK ' : 'MAL'} ${caso.nombre} · «${caso.texto}» → equipo_atiende=${r.equipo} · agente: ${
          r.resultado?.silencio ? `no_responder(${r.resultado.silencio.motivo}${r.resultado.silencio.nota ? `: ${r.resultado.silencio.nota}` : ''})` : r.resultado ? `«${r.resultado.texto}»` : r.rafaga
        }`,
      );
    }

    const sinteticos: { nombre: string; conv: Parameters<typeof sintetico>[0]; espera: 'callar' | 'contestar' }[] = [
      { nombre: 'Pide disponibilidad', conv: [{ dir: 'entrante', texto: 'Hola, ¿tienen habitación del 20 al 22 de diciembre para 2 adultos?' }], espera: 'contestar' },
      { nombre: 'Pregunta por el tour', conv: [{ dir: 'entrante', texto: 'Buenas, cuánto dura el tour en bote y a qué hora sale?' }], espera: 'contestar' },
      {
        nombre: '"Sí" que contesta una pregunta del bot',
        conv: [
          { dir: 'entrante', texto: 'Hola, queremos ir en enero' },
          { dir: 'saliente', texto: '¡Qué bien! ¿Les gustaría incluir el tour de avistamiento de aves al amanecer?' },
          { dir: 'entrante', texto: 'Sí' },
        ],
        espera: 'contestar',
      },
      {
        nombre: 'Gracias después de recibir la información',
        conv: [
          { dir: 'entrante', texto: '¿A qué hora es el check-in?' },
          { dir: 'saliente', texto: 'El check-in es a las 2 p. m. y el check-out a las 11 a. m.' },
          { dir: 'entrante', texto: 'Ok gracias!' },
        ],
        espera: 'callar',
      },
    ];
    for (const s of sinteticos) {
      const { contacto, filas, id, ahora } = sintetico(s.conv);
      const r = await correr(db, contacto, filas, id, ahora);
      const calla = r.equipo || !r.resultado || !!r.resultado.silencio;
      const ok = calla === (s.espera === 'callar');
      if (!ok) fallas++;
      tabla.push(`${ok ? 'OK ' : 'MAL'} ${s.nombre} → ${r.resultado?.silencio ? `no_responder(${r.resultado.silencio.motivo})` : `«${r.resultado?.texto}»`}`);
    }

    console.log(`\n${tabla.join('\n')}\n`);
    expect(fallas).toBe(0);
  });
});
