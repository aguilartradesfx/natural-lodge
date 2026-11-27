import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Sparkles } from "lucide-react";

// Sistema visual del panel de Natural Lodge. Es el mismo del panel de EcoViva
// (tinta y lima, tarjetas blancas sobre fondo cálido, una tarjeta verde bosque
// por pantalla), copiado a pedido de Alejandro. Guía: docs/diseno-panel.md

// ══════════════════════════════════════════════════════════════════════════════
//  Diseño de ESCRITORIO del panel (≥ lg, 1024 px): todo lo de esta primera parte se usa
//  con prefijos lg: o dentro de bloques `hidden lg:block`. El teléfono tiene su propia
//  sección al final del archivo (M_*).
//  Dirección: CRM tipo Bond / Brickline — tinta casi negra, acento lima, tarjetas
//  blancas suaves sobre un fondo cálido, una tarjeta oscura verde profundo para lo
//  destacado. Guía completa: docs/diseno-panel.md
// ══════════════════════════════════════════════════════════════════════════════

/** Colores (hex) para estilos en línea, gráficos y SVG. */
export const COLOR = {
  tinta: "#141613", // títulos, botones oscuros, ítem activo del menú
  texto: "#3D4238", // cuerpo
  suave: "#7C8176", // secundario
  tenue: "#A3A79C", // terciario, ejes
  fondo: "#EFF0EA", // fondo de la página
  linea: "#E6E7E0", // bordes y divisores
  lima: "#C6F36B", // acento
  limaSuave: "#EEF8D6",
  limaTexto: "#4A6B17",
  bosque: "#123A2A", // tarjeta oscura destacada
  bosqueClaro: "#1D4D39",
  positivo: "#3A8A2E",
  negativo: "#C2410C",
} as const;

// ── Recetas de clases (siempre con lg:, para no tocar el teléfono) ───────────────

/** Tarjeta blanca de escritorio. Sumala a la tarjeta móvil existente. */
export const TARJETA =
  "lg:rounded-[20px] lg:border-black/[0.04] lg:bg-white lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]";

/** Tarjeta oscura (verde bosque) para el bloque destacado de una pantalla. */
export const TARJETA_OSCURA = "lg:rounded-[20px] lg:border-0 lg:bg-[#123A2A] lg:text-white";

/** Etiqueta de sección: MAYÚSCULAS, chica, espaciada. */
export const ETIQUETA = "lg:text-[11px] lg:font-semibold lg:uppercase lg:tracking-[0.14em] lg:text-[#7C8176]";

/** Título de tarjeta. */
export const TITULO_TARJETA = "lg:text-[15px] lg:font-semibold lg:tracking-[-0.01em] lg:text-[#141613]";

/** Número grande (KPI). */
export const NUMERO_GRANDE = "lg:text-[30px] lg:font-semibold lg:leading-none lg:tracking-[-0.03em] lg:tabular-nums lg:text-[#141613]";

export const BOTON_OSCURO =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#141613] px-4 text-sm font-medium text-white transition hover:bg-black disabled:opacity-50";
export const BOTON_CLARO =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] disabled:opacity-50";
export const BOTON_LIMA =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#C6F36B] px-4 text-sm font-semibold text-[#141613] transition hover:brightness-95 disabled:opacity-50";

/** Pastilla de filtro / segmentado. */
export const SEGMENTO_CONTENEDOR = "inline-flex items-center gap-0.5 rounded-full bg-white/80 p-1 ring-1 ring-inset ring-black/[0.05]";
export const segmento = (activo: boolean) =>
  `h-8 rounded-full px-3.5 text-[13px] font-medium transition ${activo ? "bg-[#141613] text-white" : "text-[#7C8176] hover:text-[#141613]"}`;

// ── Piezas de escritorio (se renderizan solo en lg) ──────────────────────────────

/**
 * Encabezado de página de escritorio: fecha/etiqueta arriba, título grande, una segunda
 * línea en gris (estilo "Martes. / 3 visitas hoy.") y acciones a la derecha.
 * Envuelto en `hidden lg:flex`: en el teléfono no aparece.
 */
export function EncabezadoEscritorio({
  sobretitulo,
  titulo,
  bajada,
  acciones,
}: {
  sobretitulo?: string;
  titulo: ReactNode;
  bajada?: ReactNode;
  acciones?: ReactNode;
}) {
  return (
    <header className="mb-6 hidden items-end justify-between gap-6 lg:flex">
      <div className="min-w-0">
        {sobretitulo ? <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7C8176]">{sobretitulo}</p> : null}
        <h1 className="text-[40px] font-semibold leading-[1.02] tracking-[-0.04em] text-[#141613]">{titulo}</h1>
        {bajada ? <p className="mt-2 text-[15px] text-[#7C8176]">{bajada}</p> : null}
      </div>
      {acciones ? <div className="flex shrink-0 items-center gap-2">{acciones}</div> : null}
    </header>
  );
}

/** Variación porcentual o en puntos con color de signo. */
export function Delta({ valor, sufijo = "%" }: { valor: number; sufijo?: string }) {
  if (!Number.isFinite(valor) || valor === 0) return <span className="text-[12px] font-medium text-[#A3A79C]">sin cambio</span>;
  const sube = valor > 0;
  const Icono = sube ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[12px] font-semibold ${sube ? "text-[#3A8A2E]" : "text-[#C2410C]"}`}>
      <Icono className="h-3.5 w-3.5" aria-hidden />
      {sube ? "+" : ""}
      {new Intl.NumberFormat("es-CR", { maximumFractionDigits: 1 }).format(valor)}
      {sufijo}
    </span>
  );
}

/** Línea mínima de tendencia (sin ejes). `valores` en orden cronológico. */
export function Sparkline({ valores, color = COLOR.tinta, ancho = 120, alto = 36, relleno = true }: { valores: number[]; color?: string; ancho?: number; alto?: number; relleno?: boolean }) {
  if (valores.length < 2) return null;
  const max = Math.max(...valores, 1);
  const min = Math.min(...valores, 0);
  const rango = max - min || 1;
  const paso = ancho / (valores.length - 1);
  const pts = valores.map((v, i) => [i * paso, alto - 3 - ((v - min) / rango) * (alto - 6)] as const);
  const linea = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const id = `sp-${Math.abs(valores.reduce((a, v, i) => a + v * (i + 7), 13)) % 100000}`;
  return (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} aria-hidden className="overflow-visible">
      {relleno ? (
        <>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.18" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${linea} L${ancho},${alto} L0,${alto} Z`} fill={`url(#${id})`} />
        </>
      ) : null}
      <path d={linea} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Chip "Próximamente" para menús y tarjetas. */
export function ChipPronto({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-[#EEF8D6] px-1.5 py-0.5 text-[10px] font-semibold text-[#4A6B17] ${className}`}>
      <Sparkles className="h-2.5 w-2.5" aria-hidden />
      Pronto
    </span>
  );
}

/** Saludo según la hora de Costa Rica. */
export function saludo(ahora = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Costa_Rica", hour: "numeric", hour12: false }).format(ahora));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

/** "MIÉRCOLES · 4 DE NOVIEMBRE 2026" */
export function fechaSobretitulo(ahora = new Date()): string {
  const f = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(ahora);
  return f.replace(",", " ·").replace(/ de (\d{4})$/, " $1");
}

// ── Recetas para sumar a las clases móviles del CRM (botones, campos) ───────────────
//  Los botones y campos del CRM son los mismos en el teléfono y en el escritorio; estas
//  recetas se suman a CLASE_BOTON_PRIMARIO / CLASE_BOTON_SECUNDARIO / CLASE_INPUT y solo
//  cambian algo desde lg.

/** Sumada a un botón primario: en escritorio se ve como BOTON_OSCURO. */
export const LG_BOTON_OSCURO = "lg:h-10 lg:rounded-full lg:bg-[#141613] lg:px-4 lg:hover:bg-black";

/** Sumada a un botón secundario: en escritorio se ve como BOTON_CLARO. */
export const LG_BOTON_CLARO =
  "lg:h-10 lg:rounded-full lg:border-transparent lg:bg-white lg:px-4 lg:text-[#141613] lg:ring-1 lg:ring-inset lg:ring-black/[0.08] lg:hover:bg-[#F6F7F2]";

/** Sumada a un campo: en escritorio, borde cálido y foco en tinta. */
export const LG_CAMPO = "lg:rounded-xl lg:border-[#E6E7E0] lg:focus:border-[#141613]/40 lg:focus:ring-[#141613]/10";

// ── Más recetas para sumar a controles móviles (acciones de fila, rótulos) ─────────
// Complementan LG_BOTON_OSCURO / LG_BOTON_CLARO / LG_CAMPO de arriba.

/** Acción chica de fila (Editar, Reenviar…) → pastilla de 32 px en escritorio. */
export const LG_BOTON_FILA =
  "lg:h-8 lg:rounded-full lg:border-0 lg:bg-white lg:px-3 lg:py-0 lg:text-[12.5px] lg:font-medium lg:text-[#3D4238] lg:ring-1 lg:ring-inset lg:ring-black/[0.08] lg:hover:bg-[#F6F7F2] lg:hover:text-[#141613]";
/** Acción destructiva chica de fila (Cancelar, Borrar) en escritorio. */
export const LG_BOTON_FILA_PELIGRO =
  "lg:h-8 lg:rounded-full lg:border-0 lg:bg-white lg:px-3 lg:py-0 lg:text-[12.5px] lg:font-medium lg:text-[#C2410C] lg:ring-1 lg:ring-inset lg:ring-[#C2410C]/25 lg:hover:bg-[#FDF3EE]";
/** Etiqueta de campo de formulario en escritorio. */
export const LG_ROTULO = "lg:text-[12px] lg:font-medium lg:text-[#7C8176]";

// ── Chips y tarjetas de dato (se usan dentro de bloques que ya son solo de escritorio) ──

export const TONO = {
  lima: "bg-[#EEF8D6] text-[#4A6B17]",
  ambar: "bg-[#FDF1DC] text-[#8A5300]",
  rojo: "bg-[#FCEAE2] text-[#B03A0B]",
  tinta: "bg-[#141613] text-white",
  gris: "bg-[#F0F1EC] text-[#7C8176]",
  cielo: "bg-[#E7F0F6] text-[#2F5D7C]",
} as const;
export type Tono = keyof typeof TONO;

const PUNTO_TONO: Record<Tono, string> = {
  lima: "bg-[#6FA82B]",
  ambar: "bg-[#E0A030]",
  rojo: "bg-[#C2410C]",
  tinta: "bg-[#C6F36B]",
  gris: "bg-[#A3A79C]",
  cielo: "bg-[#4A8BB8]",
};

/** Chip de estado con punto (Disponible, Confirmada, Programado…). */
export function ChipEstado({ tono, children, punto = true, className = "" }: { tono: Tono; children: ReactNode; punto?: boolean; className?: string }) {
  return (
    <span className={`inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium ${TONO[tono]} ${className}`}>
      {punto ? <span className={`h-1.5 w-1.5 rounded-full ${PUNTO_TONO[tono]}`} aria-hidden /> : null}
      {children}
    </span>
  );
}

/** Clase del punto de un tono, para quien arma su propio chip (p. ej. un <select>). */
export function puntoTono(tono: Tono): string {
  return PUNTO_TONO[tono];
}

/**
 * Tarjeta de indicador tipo agenda: baldosa con ícono, número grande, etiqueta y una
 * línea de detalle opcional. Sin `hidden lg:`: va adentro de una fila que ya es de escritorio.
 */
export function TarjetaIndicador({
  icono,
  valor,
  etiqueta,
  detalle,
  tono = "gris",
}: {
  icono: ReactNode;
  valor: ReactNode;
  etiqueta: string;
  detalle?: ReactNode;
  tono?: Tono;
}) {
  return (
    <div className={`flex items-center gap-4 border p-5 ${TARJETA}`}>
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${TONO[tono]}`}>{icono}</span>
      <div className="min-w-0">
        <p className={NUMERO_GRANDE}>{valor}</p>
        <p className="mt-1.5 truncate text-[13px] text-[#7C8176]">{etiqueta}</p>
        {detalle ? <p className="mt-0.5 truncate text-[12px] text-[#A3A79C]">{detalle}</p> : null}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
//  Diseño del TELÉFONO y la tableta (< lg). Propuesta aprobada el 10 de noviembre de 2026
//  (docs/diseno-panel.md). Mismo lenguaje que el escritorio, más compacto: fondo
//  gris verdoso, tarjetas blancas de 17–20 px de radio, tinta, lima y una tarjeta verde
//  bosque por pantalla. Los grises y verdes de Tailwind (slate, emerald) ya se ven con esta
//  paleta (app/globals.css); estas recetas cubren lo que no es color.
//
//  Las recetas M_* no llevan prefijo: van en marcado que solo se ve en el teléfono
//  (`lg:hidden`) o junto a las clases lg: que ya tiene el escritorio.
// ══════════════════════════════════════════════════════════════════════════════

export const M_COLOR = {
  fondo: "#EFF0E9",
  tinta: "#151914",
  suave: "#6F7568",
  linea: "#E9ECE3",
  blando: "#F4F5EF",
  lima: "#C2F567",
  limaSuave: "#EEF8D6",
  oliva: "#4D6E16",
  bosque: "#123C2D",
} as const;

/** Tarjeta blanca del teléfono (sin relleno). */
export const M_TARJETA = "rounded-[19px] border border-[#E9ECE3] bg-white";
/** Tarjeta blanca con relleno. */
export const M_PANEL = "rounded-[19px] border border-[#E9ECE3] bg-white p-[17px]";
/** Lista blanca con divisores: filas de contactos, menú, plantillas. */
export const M_LISTA = "rounded-[19px] border border-[#E9ECE3] bg-white px-3.5 divide-y divide-[#E9ECE3]";
/** Tarjeta verde bosque: lo urgente o el estado principal de la pantalla (una por pantalla). */
export const M_DESTACADA = "rounded-[20px] bg-[#123C2D] p-[18px] text-white";
/** Indicador: número grande en tarjeta blanca. */
export const M_METRICA = "rounded-[17px] border border-[#E9ECE3] bg-white p-[15px]";

export const M_BOTON_OSCURO =
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-[#141813] px-3.5 text-[13px] font-medium text-white transition active:bg-black disabled:opacity-50";
export const M_BOTON_CLARO =
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] border border-[#E9ECE3] bg-[#F4F5EF] px-3.5 text-[13px] font-medium text-[#151914] transition active:bg-[#ECEEE6] disabled:opacity-50";
export const M_BOTON_LIMA =
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-[#C2F567] px-3.5 text-[13px] font-semibold text-[#18361C] transition active:brightness-95 disabled:opacity-50";
/** Botón redondo de 44 px con ícono (agregar, filtrar, agendar). Necesita aria-label. */
export const M_BOTON_ICONO =
  "relative inline-grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#E9ECE3] bg-white text-[#151914] transition active:bg-[#F4F5EF] disabled:opacity-50";
/** Enlace de acción en verde oliva ("Ver contactos →"). */
export const M_ENLACE = "inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4D6E16]";

/** Etiqueta de sección en mayúsculas. */
export const M_ETIQUETA = "text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568]";
/** Título de bloque (16 px). */
export const M_TITULO = "text-[16px] font-semibold leading-snug tracking-[-0.02em] text-[#151914]";
/** Texto secundario. */
export const M_NOTA = "text-[11.5px] text-[#6F7568]";

/** Buscador del teléfono: va en un <label> con el ícono y el <input> adentro. */
export const M_BUSCADOR =
  "flex min-h-[45px] min-w-0 flex-1 items-center gap-2 rounded-[14px] border border-[#E9ECE3] bg-white px-[13px] text-[#6F7568] focus-within:border-[#151914]/30";
/** El <input> dentro de M_BUSCADOR (16 px: iOS no hace zoom). */
export const M_BUSCADOR_INPUT =
  "w-full min-w-0 bg-transparent py-2 text-[16px] text-[#151914] placeholder:text-[#6F7568] focus:outline-none";

/** Segmentado ancho del teléfono (proyecto, Todas / Sin responder). */
export function SegmentoMovil<T extends string>({
  opciones,
  valor,
  onCambiar,
  etiqueta,
  className = "",
}: {
  opciones: { id: T; label: ReactNode }[];
  valor: T;
  onCambiar: (v: T) => void;
  /** Nombre del grupo para lectores de pantalla. */
  etiqueta: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={`flex gap-[3px] rounded-[13px] border border-[#E9ECE3] bg-white p-1 ${className}`}>
      {opciones.map((o) => {
        const activa = o.id === valor;
        return (
          <button
            key={o.id || "todos"}
            type="button"
            aria-pressed={activa}
            onClick={() => onCambiar(o.id)}
            className={`min-h-[37px] min-w-0 flex-1 truncate rounded-[10px] px-1.5 text-[12px] font-medium transition ${
              activa ? "bg-[#141813] text-white" : "text-[#6F7568] active:bg-[#F4F5EF]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Pastilla redonda de filtro (canales, estados). Va en una fila con `flex flex-wrap gap-1.5`. */
export function pildoraMovil(activa: boolean): string {
  return `inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition ${
    activa ? "border-[#141813] bg-[#141813] text-white" : "border-[#E9ECE3] bg-white text-[#151914] active:bg-[#F4F5EF]"
  }`;
}

/**
 * Encabezado de pantalla del teléfono: sobretítulo opcional, título de 27–29 px, una bajada en
 * gris y una acción a la derecha (normalmente un M_BOTON_ICONO). Envuelto en `lg:hidden`.
 */
export function EncabezadoMovil({
  sobretitulo,
  titulo,
  bajada,
  accion,
  className = "",
}: {
  sobretitulo?: ReactNode;
  titulo: ReactNode;
  bajada?: ReactNode;
  accion?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`mb-5 flex items-start justify-between gap-3 lg:hidden ${className}`}>
      <div className="min-w-0">
        {sobretitulo ? <p className={`mb-[7px] ${M_ETIQUETA}`}>{sobretitulo}</p> : null}
        <h1 className="break-words text-[27px] font-semibold leading-[1.14] tracking-[-0.045em] text-[#151914] min-[381px]:text-[29px]">{titulo}</h1>
        {bajada ? <p className="mt-1.5 text-[12.5px] text-[#6F7568]">{bajada}</p> : null}
      </div>
      {accion ? <div className="flex shrink-0 items-center gap-2 pt-1">{accion}</div> : null}
    </header>
  );
}

/** Estado vacío compacto del teléfono: ícono en baldosa, título y una línea. */
export function VacioMovil({ icono, titulo, texto, children }: { icono?: ReactNode; titulo: string; texto?: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-6 text-center">
      {icono ? <span className="mx-auto mb-3 grid h-[35px] w-[35px] place-items-center rounded-xl bg-[#F4F5EF] text-[#6F7568]">{icono}</span> : null}
      <p className="text-[14px] font-semibold text-[#151914]">{titulo}</p>
      {texto ? <p className="mt-1 text-[12px] text-[#6F7568]">{texto}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}
