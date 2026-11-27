import { describe, expect, it } from 'vitest';
import {
  agruparPorDia,
  asistentePausado,
  claseArchivo,
  claveDia,
  esEnlaceSeguro,
  etiquetaAutor,
  etiquetaDia,
  etiquetaLinea,
  fueraDeVentana,
  fusionarMensajes,
  ladoDe,
  leerCanal,
  leerFiltro,
  motivoPausaTexto,
  restanteVentana,
  sinLeer,
  vistaPrevia,
} from './logica';
import type { MensajeVista } from './tipos';

const equipo = [
  { nombre: 'Marina Zúñiga', email: 'marinaz@canonegrolodge.com' },
  { nombre: 'Recepción', email: 'recepcioncanonegro@gmail.com' },
];

function msj(o: Partial<MensajeVista> & { id: string; ocurrio_at: string }): MensajeVista {
  return {
    tipo: 'whatsapp',
    direccion: 'entrante',
    contenido: 'hola',
    autor: null,
    created_at: o.ocurrio_at,
    asunto: null,
    adjuntos: [],
    transcripcion: null,
    enviado_por: null,
    entrega: null,
    error_entrega: null,
    plantilla: null,
    publicacion: null,
    enlace: null,
    cuenta: null,
    ...o,
  };
}

describe('sinLeer', () => {
  it('escribió después de la última vez que se abrió', () => {
    expect(sinLeer({ ultimo_entrante_at: '2026-11-11T15:00:00Z', bandeja_leida_at: '2026-11-11T14:00:00Z', ultimaDireccion: 'saliente' })).toBe(true);
    expect(sinLeer({ ultimo_entrante_at: '2026-11-11T13:00:00Z', bandeja_leida_at: '2026-11-11T14:00:00Z', ultimaDireccion: 'entrante' })).toBe(false);
  });
  it('nunca abierta (importado de GHL): solo si el último mensaje es de la persona', () => {
    expect(sinLeer({ ultimo_entrante_at: '2026-11-11T15:00:00Z', bandeja_leida_at: null, ultimaDireccion: 'entrante' })).toBe(true);
    expect(sinLeer({ ultimo_entrante_at: '2026-11-11T15:00:00Z', bandeja_leida_at: null, ultimaDireccion: 'saliente' })).toBe(false);
  });
  it('si nunca escribió, nada que leer', () => {
    expect(sinLeer({ ultimo_entrante_at: null, bandeja_leida_at: null, ultimaDireccion: 'saliente' })).toBe(false);
  });
});

describe('ventana de WhatsApp y pausa del asistente', () => {
  const ahora = Date.parse('2026-11-11T15:00:00Z');
  it('24 horas desde el último mensaje de la persona', () => {
    expect(fueraDeVentana('2026-11-11T10:00:00Z', ahora)).toBe(false);
    expect(fueraDeVentana('2026-11-10T14:59:00Z', ahora)).toBe(true);
    expect(fueraDeVentana(null, ahora)).toBe(true);
    expect(restanteVentana('2026-11-11T10:00:00Z', ahora)).toBe('quedan 19 h');
    expect(restanteVentana('2026-11-10T15:30:00Z', ahora)).toBe('quedan 30 min');
    expect(restanteVentana('2026-11-09T10:00:00Z', ahora)).toBeNull();
  });
  it('pausado solo hasta la fecha', () => {
    expect(asistentePausado('2026-11-11T20:00:00Z', ahora)).toBe(true);
    expect(asistentePausado('2026-11-11T10:00:00Z', ahora)).toBe(false);
    expect(asistentePausado(null, ahora)).toBe(false);
  });
  it('quién lo pausó', () => {
    expect(motivoPausaTexto('app:whatsapp', equipo)).toBe('le escribieron desde la app de WhatsApp');
    expect(motivoPausaTexto('zernio:instagram', equipo)).toBe('le escribieron desde la bandeja de Zernio');
    expect(motivoPausaTexto('marinaz@canonegrolodge.com', equipo)).toBe('lo pausó Marina');
    expect(motivoPausaTexto('otra@x.com', equipo)).toBe('lo pausó otra');
  });
});

describe('burbujas', () => {
  it('lado de cada mensaje', () => {
    expect(ladoDe({ tipo: 'whatsapp', direccion: 'entrante', autor: null })).toBe('entrante');
    expect(ladoDe({ tipo: 'whatsapp', direccion: 'saliente', autor: 'bot' })).toBe('automatico');
    expect(ladoDe({ tipo: 'correo', direccion: 'saliente', autor: 'automatizacion' })).toBe('automatico');
    expect(ladoDe({ tipo: 'instagram', direccion: 'saliente', autor: 'ghl' })).toBe('equipo');
    expect(ladoDe({ tipo: 'whatsapp', direccion: 'saliente', autor: 'marinaz@canonegrolodge.com' })).toBe('equipo');
    expect(ladoDe({ tipo: 'comentario', direccion: 'entrante', autor: null })).toBe('comentario');
  });
  it('etiqueta de quién escribió', () => {
    const s = (autor: string | null, enviado_por: string | null = null) => etiquetaAutor({ direccion: 'saliente', autor, enviado_por }, equipo);
    expect(s('bot')).toBe('Asistente IA');
    expect(s('automatizacion')).toBe('Automatización');
    expect(s('automatizacion', 'app_automatica')).toBe('Respuesta automática del teléfono');
    expect(s('ghl')).toBe('GHL');
    expect(s('marinaz@canonegrolodge.com')).toBe('Marina Zúñiga');
    expect(s('desconocido@x.com')).toBe('desconocido');
    expect(s('zernio', 'app')).toBe('Equipo · desde el teléfono');
    expect(s('zernio', 'zernio')).toBe('Equipo · bandeja de Zernio');
    expect(etiquetaAutor({ direccion: 'entrante', autor: null, enviado_por: null }, equipo)).toBeNull();
  });
});

describe('días', () => {
  it('el día es el de Costa Rica (UTC-6)', () => {
    expect(claveDia('2026-11-12T03:00:00Z')).toBe('2026-11-11');
    expect(claveDia('2026-11-12T07:00:00Z')).toBe('2026-11-12');
  });
  it('Hoy, Ayer y fechas', () => {
    const ahora = new Date('2026-11-11T18:00:00Z');
    expect(etiquetaDia('2026-11-11', ahora)).toBe('Hoy');
    expect(etiquetaDia('2026-11-10', ahora)).toBe('Ayer');
    expect(etiquetaDia('2026-11-03', ahora)).toMatch(/3 nov/);
    expect(etiquetaDia('2025-06-03', ahora)).toMatch(/2025/);
  });
  it('agrupa por día en orden', () => {
    const g = agruparPorDia([{ ocurrio_at: '2026-11-10T15:00:00Z' }, { ocurrio_at: '2026-11-11T03:00:00Z' }, { ocurrio_at: '2026-11-11T15:00:00Z' }]);
    expect(g.map((x) => [x.clave, x.items.length])).toEqual([
      ['2026-11-10', 2],
      ['2026-11-11', 1],
    ]);
  });
});

describe('fusionarMensajes', () => {
  it('suma sin repetir, ordena y conserva el objeto si no cambió (enlaces firmados estables)', () => {
    const a = msj({ id: 'a', ocurrio_at: '2026-11-11T15:00:00Z', adjuntos: [{ url: 'https://x/a.jpg?token=1', tipo: 'image/jpeg', nombre: 'a' }] });
    const b = msj({ id: 'b', ocurrio_at: '2026-11-11T15:05:00Z' });
    const prev = [a];
    const igualConOtraFirma = { ...a, adjuntos: [{ url: 'https://x/a.jpg?token=2', tipo: 'image/jpeg', nombre: 'a' }] };
    const r = fusionarMensajes(prev, [b, igualConOtraFirma]);
    expect(r.map((x) => x.id)).toEqual(['a', 'b']);
    expect(r[0]).toBe(a);
    expect(fusionarMensajes(prev, [igualConOtraFirma])).toBe(prev);
    const conTranscripcion = { ...a, transcripcion: 'hola' };
    expect(fusionarMensajes(prev, [conTranscripcion])[0]).toBe(conTranscripcion);
  });
});

describe('archivos y filtros', () => {
  it('tipo por MIME o por extensión', () => {
    expect(claseArchivo('https://x/y', 'image/png')).toBe('imagen');
    expect(claseArchivo('https://link.bralto.io/a/b.ogg')).toBe('audio');
    expect(claseArchivo('https://link.bralto.io/a/b.mp4')).toBe('video');
    expect(claseArchivo('https://x/doc.pdf', 'application/pdf')).toBe('archivo');
  });
  it('solo enlaces http(s)', () => {
    expect(esEnlaceSeguro('https://ok.com/a')).toBe(true);
    expect(esEnlaceSeguro('javascript:alert(1)')).toBe(false);
    expect(esEnlaceSeguro(3)).toBe(false);
  });
  it('filtros de la URL', () => {
    expect(leerFiltro('sin_responder')).toBe('sin_responder');
    expect(leerFiltro('cualquiera')).toBe('todas');
    expect(leerCanal('instagram')).toBe('instagram');
    expect(leerCanal('tiktok')).toBeNull();
  });
  it('vista previa', () => {
    expect(vistaPrevia({ contenido: 'Hola\n  ¿qué tal?', asunto: null, adjuntos: 0, tipo: 'whatsapp' })).toBe('Hola ¿qué tal?');
    expect(vistaPrevia({ contenido: null, asunto: null, adjuntos: 2, tipo: 'whatsapp' })).toBe('📎 2 adjuntos');
    expect(vistaPrevia({ contenido: 'Cuerpo', asunto: 'Tarifas', adjuntos: 0, tipo: 'correo' })).toBe('Tarifas — Cuerpo');
  });
  it('nombre de la línea de WhatsApp', () => {
    expect(etiquetaLinea({ telefono: '+50685470437' }, 0)).toBe('+506 8547 0437');
    expect(etiquetaLinea(null, 1)).toBe('Línea 2');
  });
});
