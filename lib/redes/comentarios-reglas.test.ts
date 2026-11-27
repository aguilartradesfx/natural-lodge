import { describe, expect, it } from 'vitest';
import {
  ACCIONES_VACIAS,
  automatizacionesDeseadas,
  coincidePalabras,
  cubrePublicacion,
  cuerpoParaActualizar,
  estadoEnZernio,
  limpiarRegla,
  pareceUnaPregunta,
  personalizar,
  planSincronizacion,
  problemasParaZernio,
  reglasQueCoinciden,
  resumenAlcance,
  type CuentaRegla,
  type ReglaEntrada,
  type ZernioIdRegla,
} from './comentarios-reglas';

const IG: CuentaRegla = { platform: 'instagram', accountId: 'ig1', profileId: 'perfil', usuario: 'naturallodgecanonegro' };
const FB: CuentaRegla = { platform: 'facebook', accountId: 'fb1', profileId: 'perfil', usuario: 'canonegrolodge' };

function regla(extra: Partial<ReglaEntrada> = {}): ReglaEntrada {
  return {
    nombre: 'Avistamiento',
    palabras_clave: ['avistamiento'],
    coincidencia: 'contiene',
    plataformas: ['instagram', 'facebook'],
    alcance: 'todas',
    publicaciones: [],
    respuestas_publicas: [],
    mensaje_privado: 'Hola {{first_name}}, te contamos todo por acá.',
    variantes_dm: [],
    boton: null,
    acciones: { ...ACCIONES_VACIAS },
    activa: true,
    ...extra,
  };
}

describe('coincidePalabras', () => {
  it('sin palabras, cualquier comentario dispara', () => {
    expect(coincidePalabras('qué lindo', [], 'contiene')).toBe(true);
  });

  it('contiene: ignora mayúsculas, tildes, emojis y plurales', () => {
    expect(coincidePalabras('AVISTAMIENTO 🦉', ['avistamiento'], 'contiene')).toBe(true);
    expect(coincidePalabras('Avistamientos!!', ['Avistamiento'], 'contiene')).toBe(true);
    expect(coincidePalabras('Quiero info del tour', ['informacion', 'info'], 'contiene')).toBe(true);
    expect(coincidePalabras('Cuánto cuesta?', ['cuanto'], 'contiene')).toBe(true);
    expect(coincidePalabras('170 dólares la noche? 🤣', ['avistamiento'], 'contiene')).toBe(false);
  });

  it('exacta: el comentario entero, sin contar signos ni emojis en los bordes', () => {
    expect(coincidePalabras('¡Avistamiento! 🐦', ['avistamiento'], 'exacta')).toBe(true);
    expect(coincidePalabras('avistamiento.', ['Avistamiento'], 'exacta')).toBe(true);
    expect(coincidePalabras('Avistamiento \nKim Miranda', ['avistamiento'], 'exacta')).toBe(false);
    expect(coincidePalabras('quiero avistamiento', ['avistamiento'], 'exacta')).toBe(false);
  });

  it('un comentario vacío no dispara una regla con palabras', () => {
    expect(coincidePalabras('', ['precio'], 'contiene')).toBe(false);
    expect(coincidePalabras(null, ['precio'], 'exacta')).toBe(false);
  });
});

describe('pareceUnaPregunta', () => {
  it('detecta signos de pregunta y consultas típicas en español e inglés', () => {
    expect(pareceUnaPregunta('Have you visit Caño Negro?')).toBe(true);
    expect(pareceUnaPregunta('precio por noche')).toBe(true);
    expect(pareceUnaPregunta('How much for 2 nights')).toBe(true);
    expect(pareceUnaPregunta('¿Tienen disponibilidad en diciembre')).toBe(true);
  });
  it('no confunde elogios con preguntas', () => {
    expect(pareceUnaPregunta('So much to see all around you 👏')).toBe(false);
    expect(pareceUnaPregunta('Avistamiento 🐦')).toBe(false);
    expect(pareceUnaPregunta('')).toBe(false);
  });
});

describe('cubrePublicacion', () => {
  const comentario = { plataforma: 'instagram', platformPostId: '18123512986711750', postId: null };

  it('todas: cualquier publicación de las redes elegidas', () => {
    expect(cubrePublicacion(regla(), comentario)).toBe(true);
    expect(cubrePublicacion(regla({ plataformas: ['facebook'] }), comentario)).toBe(false);
    expect(cubrePublicacion(regla(), { ...comentario, plataforma: 'tiktok' })).toBe(false);
  });

  it('específicas: solo las publicaciones elegidas de esa red', () => {
    const r = regla({
      alcance: 'especificas',
      publicaciones: [{ platform: 'instagram', accountId: 'ig1', platformPostId: '18123512986711750' }],
    });
    expect(cubrePublicacion(r, comentario)).toBe(true);
    expect(cubrePublicacion(r, { ...comentario, platformPostId: '999' })).toBe(false);
    // El mismo id en otra red no cuenta.
    expect(cubrePublicacion(r, { ...comentario, plataforma: 'facebook' })).toBe(false);
  });

  it('próximas: el post programado de Zernio, por su id interno', () => {
    const r = regla({ alcance: 'proximas', publicaciones: [{ platform: 'instagram', accountId: 'ig1', postId: '66aaaaaaaaaaaaaaaaaaaaaa' }] });
    expect(cubrePublicacion(r, { plataforma: 'instagram', platformPostId: '123', postId: '66aaaaaaaaaaaaaaaaaaaaaa' })).toBe(true);
    expect(cubrePublicacion(r, { plataforma: 'instagram', platformPostId: '123', postId: null })).toBe(false);
  });
});

describe('reglasQueCoinciden', () => {
  it('solo las encendidas que coinciden en red, publicación y palabras', () => {
    const reglas = [
      { ...regla(), id: 'a' },
      { ...regla({ activa: false }), id: 'apagada' },
      { ...regla({ palabras_clave: ['precio'] }), id: 'precio' },
      { ...regla({ palabras_clave: [] , plataformas: ['facebook'] }), id: 'fb' },
    ];
    const r = reglasQueCoinciden(reglas, { plataforma: 'instagram', platformPostId: '1', postId: null, texto: 'Avistamiento 🐦' });
    expect(r.map((x) => x.id)).toEqual(['a']);
  });
});

describe('limpiarRegla', () => {
  it('limpia y valida lo que manda el editor', () => {
    const { regla: r, errores } = limpiarRegla({
      nombre: '  Precios  ',
      palabras_clave: ['Precio', 'precio', ' tarifa ', ''],
      plataformas: ['instagram', 'tiktok'],
      alcance: 'todas',
      publicaciones: [{ platform: 'instagram', accountId: 'ig1', platformPostId: '1' }],
      respuestas_publicas: ['¡Te escribimos por DM!', '  '],
      mensaje_privado: ' Hola ',
      boton: { texto: 'Reservar', url: 'https://reservations.orbebooking.com/Search/Init/O9KXc' },
      acciones: { etiquetas: ['precio', 'Precio'], avisar_equipo: true, pipeline_id: 'p1', etapa_id: 'e1' },
    });
    expect(errores).toEqual([]);
    expect(r.nombre).toBe('Precios');
    expect(r.palabras_clave).toEqual(['Precio', 'tarifa']);
    expect(r.plataformas).toEqual(['instagram']);
    expect(r.publicaciones).toEqual([]); // "todas" no guarda publicaciones
    expect(r.respuestas_publicas).toEqual(['¡Te escribimos por DM!']);
    expect(r.mensaje_privado).toBe('Hola');
    expect(r.acciones.etiquetas).toEqual(['precio']);
    expect(r.acciones.etapa_id).toBe('e1');
    expect(r.activa).toBe(false);
  });

  it('avisa lo que está mal', () => {
    const { errores } = limpiarRegla({ nombre: '', plataformas: [], boton: { texto: 'Un texto demasiado largo para el botón', url: 'canonegro' }, acciones: { pipeline_id: 'p1' } });
    expect(errores).toEqual([
      'Ponele un nombre a la regla.',
      'Elegí al menos una red (Instagram o Facebook).',
      'El texto del botón puede tener hasta 20 caracteres.',
      'El enlace del botón tiene que empezar con https://',
      'Elegí la etapa del pipeline.',
    ]);
  });
});

describe('payload de Zernio', () => {
  it('todas: una automatización por cuenta, con el DM, el botón y las respuestas rotadas', () => {
    const r = regla({
      respuestas_publicas: ['¡Te escribimos! 💚', 'Revisá tus mensajes 📩', 'Listo, te mandamos info'],
      boton: { texto: 'Ver el tour', url: 'https://canonegrolodge.com/tours' },
      coincidencia: 'exacta',
    });
    const d = automatizacionesDeseadas(r, [IG, FB]);
    expect(d.map((x) => x.clave)).toEqual(['ig1:*', 'fb1:*']);
    expect(d[0].cuerpo).toEqual({
      name: 'Avistamiento',
      trigger: 'comment',
      keywords: ['avistamiento'],
      matchMode: 'exact',
      dmMessage: 'Hola {{first_name}}, te contamos todo por acá.',
      buttons: [{ type: 'url', title: 'Ver el tour', url: 'https://canonegrolodge.com/tours' }],
      isActive: true,
      commentReply: '¡Te escribimos! 💚',
      commentReplyVariations: ['Revisá tus mensajes 📩', 'Listo, te mandamos info'],
      profileId: 'perfil',
      accountId: 'ig1',
    });
    expect(d[0].cuerpo).not.toHaveProperty('platformPostId');
  });

  it('específicas: una por publicación, solo en la cuenta de esa publicación', () => {
    const r = regla({
      alcance: 'especificas',
      plataformas: ['instagram'],
      publicaciones: [
        { platform: 'instagram', accountId: 'ig1', platformPostId: '111', preview: 'Big Day' },
        { platform: 'instagram', accountId: 'ig1', platformPostId: '222' },
        { platform: 'facebook', accountId: 'fb1', platformPostId: '333' },
      ],
    });
    const d = automatizacionesDeseadas(r, [IG, FB]);
    expect(d.map((x) => x.clave)).toEqual(['ig1:111', 'ig1:222']);
    expect(d[0].cuerpo).toMatchObject({ platformPostId: '111', postTitle: 'Big Day', accountId: 'ig1' });
  });

  it('próximas: se ata al post de Zernio con postId', () => {
    const r = regla({ alcance: 'proximas', plataformas: ['instagram', 'facebook'], publicaciones: [
      { platform: 'instagram', accountId: 'ig1', postId: '66aaaaaaaaaaaaaaaaaaaaaa' },
      { platform: 'facebook', accountId: 'fb1', postId: '66aaaaaaaaaaaaaaaaaaaaaa' },
    ] });
    const d = automatizacionesDeseadas(r, [IG, FB]);
    expect(d.map((x) => x.clave)).toEqual(['ig1:z:66aaaaaaaaaaaaaaaaaaaaaa', 'fb1:z:66aaaaaaaaaaaaaaaaaaaaaa']);
    expect(d[1].cuerpo).toMatchObject({ postId: '66aaaaaaaaaaaaaaaaaaaaaa', accountId: 'fb1' });
    expect(d[1].cuerpo).not.toHaveProperty('platformPostId');
  });

  it('las variaciones del DM solo van con "personalizar con IA"', () => {
    const sin = automatizacionesDeseadas(regla({ variantes_dm: ['Hola!', 'Buenas!'] }), [IG])[0].cuerpo;
    expect(sin).not.toHaveProperty('dmMessageVariations');
    const con = automatizacionesDeseadas(regla({ variantes_dm: ['Hola!', 'Buenas!'], acciones: { ...ACCIONES_VACIAS, ia_personaliza: true } }), [IG])[0].cuerpo;
    expect(con.dmMessageVariations).toEqual(['Hola!', 'Buenas!']);
  });

  it('la huella cambia si cambia el contenido y no si cambia el orden de las claves', () => {
    const a = automatizacionesDeseadas(regla(), [IG])[0];
    const b = automatizacionesDeseadas(regla({ mensaje_privado: 'Otro texto' }), [IG])[0];
    expect(a.firma).not.toBe(b.firma);
    expect(automatizacionesDeseadas(regla(), [IG])[0].firma).toBe(a.firma);
  });

  it('PATCH sin cuenta ni perfil', () => {
    const d = automatizacionesDeseadas(regla(), [IG])[0];
    const p = cuerpoParaActualizar(d.cuerpo);
    expect(p).not.toHaveProperty('accountId');
    expect(p).not.toHaveProperty('profileId');
    expect(p.dmMessage).toBe(d.cuerpo.dmMessage);
  });

  it('dice lo que falta para activarla', () => {
    expect(problemasParaZernio(regla(), [IG, FB])).toEqual([]);
    expect(problemasParaZernio(regla({ mensaje_privado: null }), [IG, FB])[0]).toMatch(/mensaje privado/);
    expect(problemasParaZernio(regla(), [IG])).toEqual(['Facebook no está conectado en Zernio.']);
    expect(problemasParaZernio(regla({ alcance: 'especificas', publicaciones: [{ platform: 'instagram', accountId: 'ig1', platformPostId: '1' }] }), [IG, FB])).toEqual([
      'Elegí al menos una publicación de Facebook (o quitá Facebook de la regla).',
    ]);
    expect(problemasParaZernio(regla({ boton: { texto: 'Ir', url: 'https://x.com' }, mensaje_privado: 'x'.repeat(700) }), [IG, FB])[0]).toMatch(/640/);
  });
});

describe('planSincronizacion y estado', () => {
  const r = regla({ plataformas: ['instagram', 'facebook'] });
  const deseadas = automatizacionesDeseadas(r, [IG, FB]);
  const existente = (clave: string, firma: string, activa = true): ZernioIdRegla => ({
    clave,
    accountId: clave.split(':')[0],
    platform: clave.startsWith('ig') ? 'instagram' : 'facebook',
    automationId: `auto-${clave}`,
    firma,
    activa,
  });

  it('crea lo nuevo, actualiza lo cambiado o pausado, borra lo que sobra', () => {
    const plan = planSincronizacion(deseadas, [existente('ig1:*', 'vieja'), existente('ig1:999', 'x')]);
    expect(plan.crear.map((d) => d.clave)).toEqual(['fb1:*']);
    expect(plan.actualizar.map((a) => a.existente.clave)).toEqual(['ig1:*']);
    expect(plan.borrar.map((b) => b.clave)).toEqual(['ig1:999']);

    const igual = planSincronizacion(deseadas, deseadas.map((d) => existente(d.clave, d.firma)));
    expect(igual.crear.length + igual.actualizar.length + igual.borrar.length).toBe(0);
    expect(igual.iguales.length).toBe(2);

    const pausada = planSincronizacion(deseadas, deseadas.map((d) => existente(d.clave, d.firma, false)));
    expect(pausada.actualizar.length).toBe(2);
  });

  it('estado en Zernio', () => {
    expect(estadoEnZernio({ ...r, zernio_ids: [], sync_error: null }, [IG, FB])).toBe('sin_activar');
    expect(estadoEnZernio({ ...r, zernio_ids: deseadas.map((d) => existente(d.clave, d.firma)), sync_error: null }, [IG, FB])).toBe('activa');
    expect(estadoEnZernio({ ...r, mensaje_privado: 'cambió', zernio_ids: deseadas.map((d) => existente(d.clave, d.firma)), sync_error: null }, [IG, FB])).toBe('cambios');
    expect(estadoEnZernio({ ...r, zernio_ids: deseadas.map((d) => existente(d.clave, d.firma, false)), sync_error: null }, [IG, FB])).toBe('pausada');
    expect(estadoEnZernio({ ...r, zernio_ids: [], sync_error: 'Zernio 409' }, [IG, FB])).toBe('error');
  });
});

describe('textos', () => {
  it('resumen del alcance', () => {
    expect(resumenAlcance(regla())).toBe('Todas las publicaciones');
    expect(resumenAlcance(regla({ alcance: 'especificas', plataformas: ['instagram'], publicaciones: [{ platform: 'instagram', accountId: 'ig1', platformPostId: '1' }, { platform: 'instagram', accountId: 'ig1', platformPostId: '2' }] }))).toBe('2 publicaciones');
    expect(resumenAlcance(regla({ alcance: 'proximas' }))).toBe('Próximas: ninguna elegida');
  });

  it('personaliza como Zernio para la vista previa', () => {
    expect(personalizar('Hola {{first_name}}, ¡gracias!', { nombre: 'Ana María Mora' })).toBe('Hola Ana, ¡gracias!');
    expect(personalizar('Hola {{first_name}}!', { nombre: null, usuario: null })).toBe('Hola!');
    expect(personalizar('{{name}} (@{{username}})', { nombre: 'Ana Mora', usuario: 'anamora' })).toBe('Ana Mora (@anamora)');
  });
});
