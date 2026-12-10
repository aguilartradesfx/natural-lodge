import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePanel } from '@/lib/crm/panel';
import { leerAjuste } from '@/lib/ajustes';
import { EncabezadoEscritorio, EncabezadoMovil, TARJETA } from '@/components/panel/disenio';
import { Leyenda, Lista, Nota, P, Pantalla, Paso, Seccion } from '@/components/guide/GuideUI';
import { PantallaAgentes, PantallaProbar } from '@/components/guide/Screens';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Manual' };

const INDICE = [
  ['panel', 'El panel', 'Cómo está ordenado'],
  ['bandeja', 'Bandeja', 'WhatsApp, Instagram y Messenger'],
  ['contactos', 'Contactos, pipeline y tareas', 'Las personas y sus consultas'],
  ['reservas', 'Reservas', 'Lo que llega de Orbe'],
  ['marketing', 'Redes y reseñas', 'Publicar, comentarios, reseñas'],
  ['automatizaciones', 'Automatizaciones', 'Lo que pasa solo'],
  ['asistente', 'El asistente IA', 'Encender, canales, prompts'],
  ['decide', 'Cómo decide el asistente', 'El orden exacto'],
  ['pausar', 'Pasar al equipo y pausar', 'Cuándo se calla y cómo reanudarlo'],
  ['probar', 'Probar', 'Conversaciones de prueba'],
  ['revision', 'Revisión', 'Cómo aprende sin cambiar solo'],
  ['conexiones', 'Conexiones pendientes', 'Lo que todavía falta'],
  ['falla', 'Cuando algo no funciona', 'Qué mirar primero'],
] as const;

export default async function Guia() {
  const { db } = await requirePanel();
  const [{ data: evento }, { data: estado }, canales, config] = await Promise.all([
    db.from('nlcn_agent_prompts').select('display_name, is_enabled').eq('is_event', true).maybeSingle(),
    db.from('nlcn_bot_state').select('is_enabled').eq('id', 1).maybeSingle(),
    leerAjuste(db, 'bot_canales'),
    leerAjuste(db, 'bot_config'),
  ]);
  const nombreEvento = (evento?.display_name as string | undefined) || 'el evento';
  const canalesOn = (['whatsapp', 'instagram', 'messenger'] as const).filter((c) => canales[c]).map((c) => ({ whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger' })[c]);

  return (
    <>
      <EncabezadoMovil sobretitulo="Sistema" titulo="Manual" bajada="Cómo usar el panel de Natural Lodge." />
      <EncabezadoEscritorio sobretitulo="Sistema" titulo="Manual." bajada="Cómo usar el panel de Natural Lodge, área por área, y cómo piensa el asistente." />

      <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="lg:self-stretch">
        <nav aria-label="Índice del manual" className={`mb-4 rounded-[19px] border border-[#E9ECE3] bg-white p-3 lg:sticky lg:top-5 lg:mb-0 lg:max-h-[calc(100dvh-2.5rem)] lg:overflow-y-auto lg:p-4 ${TARJETA}`}>
          <p className="px-2 pb-2 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#7C8176]">Contenido</p>
          <ol className="grid gap-0.5 sm:grid-cols-2 lg:grid-cols-1">
            {INDICE.map(([id, t, d], i) => (
              <li key={id}>
                <a href={`#${id}`} className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[#F6F7F2]">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F0F1EC] text-[11px] font-semibold tabular-nums text-[#3D4238]">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium text-[#141613]">{t}</span>
                    <span className="block truncate text-[11.5px] text-[#A3A79C]">{d}</span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        </div>

        <div className="min-w-0">
          <Seccion id="panel" eyebrow="Capítulo 1" titulo="El panel, de un vistazo">
            <P>
              Todo lo que antes estaba en GoHighLevel vive ahora acá: las conversaciones, los contactos, las oportunidades, las reservas de Orbe, las redes, las reseñas, las
              automatizaciones y el asistente. A la izquierda (en el teléfono, abajo y en «Más») está el menú por áreas:
            </P>
            <Lista
              items={[
                <><b>CRM</b>: Bandeja, Contactos, Pipeline, Tareas e Importar.</>,
                <><b>Lodge</b>: Reservas. Lo marcado «Pronto» todavía no está.</>,
                <><b>Marketing</b>: Redes, Publicaciones, Comenta y recibe, Reseñas.</>,
                <><b>Automatización</b>: Automatizaciones y Plantillas.</>,
                <><b>Asistente IA</b>: Agentes, Probar y Revisión.</>,
                <><b>Sistema</b>: Conexiones, Usuarios y este manual.</>,
              ]}
            />
            <P>La campana de arriba («Avisos») junta lo que necesita a una persona: por ejemplo, cuando el asistente pasa una conversación al equipo. Cada aviso lleva directo a la conversación.</P>
          </Seccion>

          <Seccion id="bandeja" eyebrow="Capítulo 2" titulo="Bandeja: WhatsApp, Instagram y Messenger">
            <P>
              Los mensajes de las tres redes llegan a una sola bandeja, por persona. Si alguien escribió por Instagram y después por WhatsApp, es la misma conversación con todo su historial
              (incluido lo importado de GHL).
            </P>
            <Nota titulo="Lo más importante">
              <p>
                Cuando alguien del equipo le escribe a una persona, el asistente se pausa con ella ({config.pausa_horas_traspaso} horas por defecto) para no meterse en una conversación que ya
                lleva un humano. Desde la bandeja o la ficha del contacto se puede reanudar.
              </p>
            </Nota>
            <P>WhatsApp solo deja escribir libremente dentro de las 24 horas desde el último mensaje del cliente. Pasado ese plazo hay que mandar una plantilla aprobada por Meta.</P>
          </Seccion>

          <Seccion id="contactos" eyebrow="Capítulo 3" titulo="Contactos, pipeline y tareas">
            <P>
              <b>Contactos</b> son todas las personas: huéspedes, prospectos, agencias y proveedores. La ficha muestra su historial completo, sus reservas, sus oportunidades y sus etiquetas.
              El tipo importa: el asistente trata distinto a una agencia que a un huésped.
            </P>
            <P>
              <b>Pipeline</b> tiene dos tableros: «Travel Agency Partnerships» (las agencias, importado de GHL) y «Ventas directas (huéspedes)». Cuando un huésped le da fechas o pide precio
              al asistente, el asistente deja la consulta en la primera etapa de Ventas directas para que nadie la pierda de vista.
            </P>
            <P>
              <b>Tareas</b> son los pendientes del equipo. El asistente crea una tarea «Contestar a …» cada vez que le promete a alguien que el equipo lo va a contactar (una por persona, hasta que
              la marquen hecha).
            </P>
          </Seccion>

          <Seccion id="reservas" eyebrow="Capítulo 4" titulo="Reservas">
            <P>
              Las reservas llegan solas desde Orbe y quedan enlazadas al contacto. Una reserva cuenta como activa para el asistente si está en estado «Book» (nueva), «Commit» (confirmada) o
              «Modify», y todavía no pasó el check-out. Antes solo contaba «Commit» y por eso el agente de Soporte casi nunca contestaba.
            </P>
          </Seccion>

          <Seccion id="marketing" eyebrow="Capítulo 5" titulo="Redes, publicaciones, comentarios y reseñas">
            <Lista
              items={[
                <><b>Redes</b>: la actividad de Instagram, Facebook y WhatsApp.</>,
                <><b>Publicaciones</b>: crear y programar posts.</>,
                <><b>Comenta y recibe</b>: qué pasa cuando alguien comenta una palabra en un post (por ejemplo, recibir información por mensaje directo) y en qué posts aplica.</>,
                <><b>Reseñas</b>: las de Google y Facebook, con una IA que propone (o publica, si así se configura) la respuesta. Se prende y se apaga desde ahí.</>,
              ]}
            />
          </Seccion>

          <Seccion id="automatizaciones" eyebrow="Capítulo 6" titulo="Automatizaciones y plantillas">
            <P>
              Las automatizaciones son lo que pasa solo: mensajes antes del check-in, la secuencia de correos a agencias, el aviso al equipo cuando el asistente escala. Vienen todas apagadas;
              cada una dice qué necesita conectado para funcionar. Las plantillas son los textos de correo y WhatsApp que usan.
            </P>
            <P>
              Cuando el asistente pasa una conversación al equipo, además de la campana del panel les llega un WhatsApp desde la línea del lodge a los números marcados en{' '}
              <Link href="/avisos" className="font-medium text-[#4D6E16] underline-offset-2 hover:underline">
                Sistema → Avisos
              </Link>
              : las personas de Usuarios con «Recibe los avisos» y los números que agreguen ahí con un nombre (Recepción, un celular de guardia…). Llega una vez por tema.
            </P>
          </Seccion>

          <Seccion id="asistente" eyebrow="Capítulo 7" titulo="El asistente IA: la pantalla Agentes">
            <P>
              Hoy el asistente está <b>{estado?.is_enabled === false ? 'apagado' : 'encendido'}</b> y contesta por{' '}
              <b>{canalesOn.length ? canalesOn.join(', ') : 'ningún canal (todos apagados)'}</b>. Para que conteste por un canal tienen que estar encendidos los dos: el interruptor general
              y el del canal.
            </P>
            <Pantalla url="panel · Asistente IA · Agentes">
              <PantallaAgentes />
            </Pantalla>
            <Leyenda
              items={[
                { t: 'Interruptor general', d: 'Apaga o enciende el asistente en todos los canales a la vez. Vale desde el siguiente mensaje.' },
                { t: 'Canales', d: 'WhatsApp, Instagram y Messenger, cada uno con su interruptor. Vienen apagados: se encienden uno por uno cuando el equipo esté listo.' },
                { t: 'Agentes', d: `Ventas (prospectos), Soporte (huéspedes con reserva) y ${nombreEvento} (el agente de evento, que tiene nombre, palabras clave y encendido propios).` },
                { t: 'Instrucciones', d: 'El texto que define cómo habla y qué sabe cada agente. El panel le suma solo el contexto de cada persona; no hace falta escribirlo.' },
                { t: 'Historial', d: 'Cada vez que se guarda queda una versión. Desde el historial se ven las diferencias y se puede volver a cualquiera (queda como versión nueva).' },
              ]}
            />
            <Nota titulo="El asistente de prompts">
              <p>
                Con el botón «Asistente de prompts» se escribe una idea en palabras simples («si preguntan por mascotas, decí que…»). Claude la redacta, la integra en los agentes que elijas y
                muestra el comparativo en verde y rojo. Nada se aplica sin apretar «Aplicar».
              </p>
            </Nota>
            <P>
              <b>Qué sabe de cada persona.</b> Antes de contestar, el asistente recibe: nombre, si es huésped, prospecto o agencia, en qué idioma escribe, por qué canal, la hora de Costa Rica,
              su reserva activa (y si ya se hospedó antes), su consulta abierta en el pipeline, las notas del equipo, y la conversación de los últimos 30 días por todos los canales, con lo que
              escribió el equipo incluido.
            </P>
          </Seccion>

          <Seccion id="decide" eyebrow="Capítulo 8" titulo="Cómo decide el asistente, paso a paso">
            <P>Cada mensaje que llega pasa por estas preguntas, en este orden. La primera que dice «sí» decide.</P>
            <div className="my-4 grid gap-2.5">
              <Paso q="1" titulo="¿El interruptor general o el del canal están apagados?">No contesta. El mensaje queda en la bandeja para el equipo.</Paso>
              <Paso q="2" titulo="¿El contacto tiene la etiqueta «bot desactivado» o «stop bot»?">No contesta a esa persona, nunca, hasta que le quiten la etiqueta.</Paso>
              <Paso q="3" titulo="¿El asistente está pausado con esa persona?">No contesta. Pasa cuando alguien del equipo le escribió o cuando el propio asistente la pasó al equipo.</Paso>
              <Paso q="4" titulo="¿Siguen llegando mensajes?">
                Espera {config.espera_segundos} segundos. Si en ese tiempo la persona manda otro mensaje, espera a ese y contesta todo junto, en una sola respuesta.
              </Paso>
              <Paso q="5" titulo="¿Es solo un 👍, un emoji o un sticker?">Si lo último que se le dijo no era una pregunta, no contesta: es una despedida.</Paso>
              <Paso q="6" titulo="¿Mandó una foto o una nota de voz?">La foto se describe y el audio se transcribe para que el asistente entienda qué mandó.</Paso>
              <Paso q="7" titulo="¿Pidió hablar con una persona?">Contesta que el equipo lo contacta, pasa la conversación al equipo y se pausa (capítulo 9).</Paso>
              <Paso q="8" titulo={`¿Mencionó alguna palabra de ${nombreEvento}?`}>Si el evento está encendido, contesta el agente de evento.</Paso>
              <Paso q="9" titulo="¿Tiene una reserva activa?">Contesta Soporte.</Paso>
              <Paso q="→" titulo="Si nada de lo anterior aplicó">Contesta Ventas.</Paso>
            </div>
            <Nota tono="ambar" titulo="Un detalle del orden">
              <p>El evento va antes que la reserva: un huésped hospedado que pregunta por {nombreEvento} lo atiende el agente de evento, no Soporte.</p>
            </Nota>
          </Seccion>

          <Seccion id="pausar" eyebrow="Capítulo 9" titulo="Cuándo pasa la conversación al equipo, y cómo pausarlo">
            <P>El asistente pasa la conversación a una persona cuando:</P>
            <Lista
              items={[
                'la persona pide hablar con alguien;',
                'es una agencia u operador (así lo pide el prompt de Ventas);',
                'hay algo urgente (llegó y está cerrado, un pago, una queja) o pregunta algo que el asistente no sabe;',
                'en su respuesta promete que el Departamento de Ventas y Reservaciones lo va a contactar.',
              ]}
            />
            <P>Cuando pasa, en este orden: la respuesta sale; suena la campana con un enlace a la conversación; queda una tarea «Contestar a …»; queda anotado en el historial del contacto; y el asistente se pausa con esa persona {config.pausa_horas_traspaso} horas para que el equipo siga.</P>
            <Nota titulo="Si solo prometió consultarlo y siguió preguntando">
              <p>
                Si la respuesta dice «lo consulto con el Departamento» pero termina con una pregunta («¿buscan solo hospedaje?»), el equipo queda avisado igual, pero el asistente no se pausa:
                sigue juntando los datos que faltan.
              </p>
            </Nota>
            <P>
              <b>Para que el asistente no le conteste a alguien:</b> escribirle desde la bandeja (lo pausa {config.pausa_horas_traspaso} horas), o ponerle la etiqueta «bot desactivado» (para
              siempre). Para apagarlo en todo un canal o del todo, usá los interruptores de la pantalla Agentes.
            </P>
          </Seccion>

          <Seccion id="probar" eyebrow="Capítulo 10" titulo="Probar antes de cambiar">
            <P>
              En «Probar» se conversa con el asistente como si fueras un huésped. Usa exactamente lo mismo que el asistente real (las mismas instrucciones, el mismo orden de decisión, el mismo
              contexto), pero <b>no envía nada a nadie ni guarda nada</b>: lo que haría (pasar al equipo, registrar una consulta) se muestra al lado.
            </P>
            <Pantalla url="panel · Asistente IA · Probar">
              <PantallaProbar />
            </Pantalla>
            <Leyenda
              items={[
                { t: 'La respuesta', d: 'Con el agente que contestó y, si corresponde, la marca «Pasa al equipo».' },
                { t: 'Qué haría', d: 'Idioma detectado, si tiene reserva, si avisaría al equipo y se pausaría, si registraría la consulta, y el contexto del CRM que recibió.' },
              ]}
            />
            <P>Se puede simular un contacto inventado (nombre, tipo, si está hospedado) o elegir uno real: en ese caso usa su ficha, su reserva y su consulta abierta.</P>
          </Seccion>

          <Seccion id="revision" eyebrow="Capítulo 11" titulo="Revisión: cómo aprende sin cambiar solo">
            <P>
              Cada día las conversaciones del asistente se resumen y se ordenan por prioridad (escaló, dio error, pasó a ventas, fue larga). En «Revisión» se leen, se marca con 👍 o 👎 cada
              respuesta y se escribe qué debería haber hecho.
            </P>
            <Nota titulo="Las dos aprobaciones">
              <p>
                Con el comentario, la IA propone una regla. Primero una persona la aprueba (o la edita, o la rechaza). Después, en «Aplicar al prompt», se ve el texto exacto que entra al prompt
                y recién ahí se aplica. Si la regla ya existía, la IA lo avisa: el problema no es que falte, es que el asistente no la siguió.
              </p>
            </Nota>
          </Seccion>

          <Seccion id="conexiones" eyebrow="Capítulo 12" titulo="Conexiones pendientes">
            <P>
              El estado real de cada conexión está en <Link href="/conexiones" className="font-medium text-[#4D6E16] underline-offset-2 hover:underline">Conexiones</Link>. Al día de hoy:
            </P>
            <Lista
              items={[
                'Instagram y Facebook están conectados por Zernio.',
                'Las dos líneas de WhatsApp se conectan aparte; hasta entonces el asistente no puede contestar por WhatsApp aunque el interruptor esté encendido.',
                'El correo sale y entra por Resend: confirmaciones y recordatorios de reservas, la secuencia a agencias y los avisos por correo. Las respuestas entran al historial del contacto (con aviso en la campana) y le llega una copia al buzón del equipo.',
                'Las notas de voz necesitan la llave de transcripción configurada en el servidor; sin ella, el asistente le pide a la persona que escriba.',
                'El aviso al equipo por WhatsApp llega a los números marcados en Sistema → Avisos; el de correo, además, necesita estar encendido ahí y un correo para enviar. El aviso en la campana funciona siempre.',
              ]}
            />
          </Seccion>

          <Seccion id="falla" eyebrow="Capítulo 13" titulo="Cuando algo no funciona">
            <div className="grid gap-2.5">
              <Paso q="?" titulo="El asistente no le contestó a alguien">
                Revisá en orden: interruptor general, interruptor del canal, etiqueta «bot desactivado», si está pausado con esa persona (alguien del equipo le escribió), y si fue solo un emoji.
              </Paso>
              <Paso q="?" titulo="Contestó en el idioma equivocado">Probá el mismo mensaje en «Probar» y mirá el idioma detectado. Si el contacto tiene idioma en la ficha, revisá que esté bien.</Paso>
              <Paso q="?" titulo="Contestó algo mal">Marcalo en «Revisión» con 👎 y escribí qué debería haber dicho: así se propone una regla.</Paso>
              <Paso q="?" titulo="Sonó la campana «no pudo contestarle»">El mensaje no se pudo enviar (por ejemplo, WhatsApp fuera de las 24 horas). Contestá desde la bandeja.</Paso>
            </div>
          </Seccion>
        </div>
      </div>
    </>
  );
}
