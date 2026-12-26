/**
 * El borrador del editor de cinturones: qué se teclea, qué le falta para
 * poder guardarse y qué se manda. Sin React ni red, para probarlo solo.
 */
import type { CambiosListaGrados, GradoCatalogo, ListaGrados } from './catalogo';
import type { ClaveTexto } from './i18n';

export interface CamposLista {
  name: string;
  sourceLabel: string;
  sourceUrl: string;
  sourceEdition: string;
  sourceScope: string;
  sourceNotes: string;
}

export interface GradoBorrador extends Omit<GradoCatalogo, 'id' | 'number'> {
  /** El id del grado; si aún no se ha guardado, uno inventado por el editor. */
  clave: string;
  id?: string;
  /** Lo tecleado, tal cual: un número a medias también hay que poder verlo. */
  numero: string;
}

export interface Borrador {
  campos: CamposLista;
  grados: GradoBorrador[];
}

export const MAX_GRADOS = 100;

export function aBorrador(lista: ListaGrados | null): Borrador {
  return {
    campos: {
      name: lista?.name ?? '',
      sourceLabel: lista?.sourceLabel ?? '',
      sourceUrl: lista?.sourceUrl ?? '',
      sourceEdition: lista?.sourceEdition ?? '',
      sourceScope: lista?.sourceScope ?? '',
      sourceNotes: lista?.sourceNotes ?? '',
    },
    grados: (lista?.grades ?? []).map((g) => ({
      clave: g.id,
      id: g.id,
      name: g.name,
      family: g.family,
      numero: g.number === null ? '' : String(g.number),
      color: g.color,
      secondaryColor: g.secondaryColor,
      pattern: g.pattern,
      competitionGroup: g.competitionGroup,
    })),
  };
}

export function gradoNuevo(clave: string): GradoBorrador {
  return {
    clave,
    name: '',
    family: 'local',
    numero: '',
    color: '#ffffff',
    secondaryColor: null,
    pattern: 'solid',
    competitionGroup: null,
  };
}

/** Sube (−1) o baja (+1) un grado un puesto. En los extremos no hace nada. */
export function moverGrado(
  grados: readonly GradoBorrador[],
  indice: number,
  salto: 1 | -1,
): GradoBorrador[] {
  const copia = [...grados];
  const destino = indice + salto;
  if (destino >= 0 && destino < copia.length) {
    [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
  }
  return copia;
}

/** El enlace si se puede abrir: `javascript:` y compañía no pasan. */
export function enlaceSeguro(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    const { protocol, href } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Lo que hay que corregir antes de guardar: el texto de cada aviso, por campo
 * (`name`, `sourceUrl`, `<clave>.name`, `<clave>.numero`) y en el orden de la
 * pantalla. Vacío si está bien.
 */
export function revisarBorrador({ campos, grados }: Borrador): Record<string, ClaveTexto> {
  const fallos: Record<string, ClaveTexto> = {};
  if (!campos.name.trim()) fallos.name = 'catalog.errorNombre';
  if (campos.sourceUrl.trim() && !enlaceSeguro(campos.sourceUrl.trim())) {
    fallos.sourceUrl = 'catalog.errorUrl';
  }
  const nombres = new Set<string>();
  for (const { clave, name, numero } of grados) {
    // Igual que el servidor: «Verde» y «verde » son el mismo cinturón.
    const nombre = name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
    if (!nombre) fallos[`${clave}.name`] = 'catalog.errorGradoNombre';
    else if (nombres.has(nombre)) fallos[`${clave}.name`] = 'catalog.errorGradoDuplicado';
    nombres.add(nombre);
    if (numero && !/^([1-9]\d?|100)$/.test(numero)) {
      fallos[`${clave}.numero`] = 'catalog.errorNumero';
    }
  }
  return fallos;
}

/** Lo que se manda al servidor. `conGrupos`: si el arte tiene reglamento de competencia. */
export function aCambios(
  { campos, grados }: Borrador,
  { publicar, conGrupos }: { publicar: boolean; conGrupos: boolean },
): CambiosListaGrados {
  const opcional = (valor: string) => valor.trim() || null;
  return {
    name: campos.name.trim(),
    sourceLabel: opcional(campos.sourceLabel),
    sourceUrl: opcional(campos.sourceUrl),
    sourceEdition: opcional(campos.sourceEdition),
    sourceScope: opcional(campos.sourceScope),
    sourceNotes: opcional(campos.sourceNotes),
    isPublished: publicar,
    grades: grados.map((g) => ({
      ...(g.id && { id: g.id }),
      name: g.name.trim(),
      family: g.family,
      number: g.numero ? Number(g.numero) : null,
      color: g.color,
      secondaryColor: g.pattern === 'solid' ? null : g.secondaryColor,
      pattern: g.pattern,
      competitionGroup: conGrupos ? g.competitionGroup : null,
    })),
  };
}
