'use client';

import { useCallback } from 'react';
import type { GrupoFiltro } from '@/components/Filtros';
import { useAuth } from './auth';
import { useI18n } from './i18n';

/**
 * Las artes del club y el cinturón de cada persona en cada una, como las manda
 * la API. Los nombres y los colores salen de la lista del club: aquí no hay
 * ninguna escrita.
 */
interface Pintura {
  color: string | null;
  secondaryColor: string | null;
  pattern: string | null;
}

export interface Grado extends Pintura {
  id: string;
  name: string;
}

export interface Arte {
  slug: string;
  name: string;
  /** Del inicial al más alto. `null`: el club no usa cinturones en este arte. */
  grades: Grado[] | null;
}

export interface Cinturon extends Pintura {
  /** El `slug` del arte. */
  art: string;
  gradeId: string | null;
  /** Sin él, entrena ese arte y todavía no tiene cinturón. */
  name: string | null;
}

/** El punto de color: uno solo, o los dos repartidos como en el cinturón. */
export function fondoCinturon({ color, secondaryColor, pattern }: Pintura): string | undefined {
  if (!color || !secondaryColor) return color ?? undefined;
  const [a, b] = [color, secondaryColor];
  switch (pattern) {
    case 'stripe':
      return `linear-gradient(${a} 0 36%, ${b} 36% 64%, ${a} 64%)`;
    case 'tip':
      return `linear-gradient(90deg, ${a} 0 62%, ${b} 62%)`;
    case 'bands':
      return `linear-gradient(90deg, ${a} 0 18%, ${b} 18% 32%, ${a} 32% 43%, ${b} 43% 57%, ${a} 57% 68%, ${b} 68% 82%, ${a} 82%)`;
    default:
      return `linear-gradient(135deg, ${a} 0 50%, ${b} 50% 100%)`;
  }
}

const SIN_ARTES: Arte[] = [];

/** Las artes del club de la sesión. */
export function useArtes() {
  const { club } = useAuth();
  const artes = club?.arts ?? SIN_ARTES;
  const varias = artes.length > 1;
  /** De qué arte es un cinturón. Nada si el club solo enseña una. */
  const arteSiHayVarias = useCallback(
    (slug: string) => (varias ? artes.find((a) => a.slug === slug)?.name : undefined),
    [artes, varias],
  );
  return { artes, varias, conCinturones: artes.filter((a) => a.grades), arteSiHayVarias };
}

const SIN_CINTURON = 'sin';
const EL_QUE_TIENE = 'actual';

/**
 * Los desplegables con los que el maestro pone el cinturón, uno por arte, y lo
 * que se manda a la API al guardar.
 *
 * Con una sola arte se elige el cinturón y ya. Con varias hay que poder decir
 * que alguna no la entrena, y en la que no usa cinturones solo cuenta eso.
 *
 * `elegido` es lo que se ha tocado, por arte: empieza vacío.
 */
export function useCamposDeCinturon(
  belts: Cinturon[],
  elegido: Record<string, string>,
  elegir: (elegido: Record<string, string>) => void,
) {
  const { t } = useI18n();
  const { artes, varias } = useArtes();

  const suyoEn = (arte: Arte) => belts.find((b) => b.art === arte.slug);
  const deAntes = (arte: Arte): string => {
    const suyo = suyoEn(arte);
    if (!suyo) return varias ? '' : SIN_CINTURON;
    if (!suyo.name) return SIN_CINTURON;
    return arte.grades?.some((g) => g.id === suyo.gradeId) ? suyo.gradeId! : EL_QUE_TIENE;
  };

  const campos = artes
    .filter((arte) => varias || arte.grades)
    .map((arte) => ({
      clave: arte.slug,
      etiqueta: varias ? arte.name : t('comun.cinturon'),
      valor: elegido[arte.slug] ?? deAntes(arte),
      onChange: (v: string) => elegir({ ...elegido, [arte.slug]: v }),
      opciones: [
        ...(varias ? [{ valor: '', etiqueta: t('comun.noLoEntrena') }] : []),
        {
          valor: SIN_CINTURON,
          etiqueta: t(arte.grades ? 'comun.sinCinturon' : 'comun.loEntrena'),
        },
        // El suyo ya no está en la lista del club: lo conserva hasta que le
        // pongan otro.
        ...(deAntes(arte) === EL_QUE_TIENE
          ? [
              {
                valor: EL_QUE_TIENE,
                etiqueta: suyoEn(arte)!.name!,
                punto: fondoCinturon(suyoEn(arte)!),
              },
            ]
          : []),
        ...(arte.grades ?? []).map((g) => ({
          valor: g.id,
          etiqueta: g.name,
          punto: fondoCinturon(g),
        })),
      ],
    }));

  /**
   * Solo lo que cambió. `esNuevoAlumno`: aunque no se toque nada, entrena la
   * única arte del club.
   */
  function pedidos(esNuevoAlumno = false) {
    return artes.flatMap(
      (arte): { art: string; gradeId?: string | null; remove?: boolean }[] => {
        const valor = elegido[arte.slug] ?? deAntes(arte);
        if (valor === deAntes(arte)) {
          return esNuevoAlumno && !varias ? [{ art: arte.slug, gradeId: null }] : [];
        }
        if (!valor) return [{ art: arte.slug, remove: true }];
        return [{ art: arte.slug, gradeId: valor === SIN_CINTURON ? null : valor }];
      },
    );
  }

  return { campos, pedidos };
}

/**
 * Los filtros por arte y por cinturón de un listado, y lo que viaja a la API.
 *
 * Un cinturón guardado que ya no está en la lista del club no filtra nada. Vale
 * también por su nombre: así se guardaba cuando solo había hapkido.
 */
export function useFiltrosDeCinturon(
  filtros: { arte: string; cinturon: string },
  cambiar: (parte: { arte?: string; cinturon?: string }) => void,
) {
  const { t } = useI18n();
  const { artes, varias, conCinturones } = useArtes();

  const arte = varias ? artes.find((a) => a.slug === filtros.arte) : undefined;
  const listas = conCinturones.filter((a) => !arte || a === arte);
  const grado = listas
    .flatMap((a) => a.grades!)
    .find((g) => g.id === filtros.cinturon || g.name === filtros.cinturon);

  const grupos: GrupoFiltro[] = [];
  if (varias) {
    grupos.push({
      clave: 'arte',
      etiqueta: t('comun.arte'),
      valor: arte?.slug ?? '',
      onChange: (v) => cambiar({ arte: v, cinturon: '' }),
      opciones: [
        { valor: '', etiqueta: t('filtros.todasArtes') },
        ...artes.map((a) => ({ valor: a.slug, etiqueta: a.name })),
      ],
    });
  }
  if (listas.length) {
    grupos.push({
      clave: 'cinturon',
      etiqueta: t('comun.cinturon'),
      valor: grado?.id ?? '',
      onChange: (v) => cambiar({ cinturon: v }),
      opciones: [
        { valor: '', etiqueta: t('filtros.todosCinturones') },
        ...listas.flatMap((a) =>
          a.grades!.map((g) => ({
            valor: g.id,
            etiqueta: listas.length > 1 ? `${a.name} · ${g.name}` : g.name,
            punto: fondoCinturon(g),
          })),
        ),
      ],
    });
  }

  const usaCinturones = conCinturones.length > 0;
  return {
    usaCinturones,
    grupos,
    art: arte?.slug,
    grade: grado?.id,
    ordenes: usaCinturones
      ? [
          { valor: 'cinturon_desc', etiqueta: t('orden.cinturon_desc') },
          { valor: 'cinturon', etiqueta: t('orden.cinturon') },
        ]
      : [],
  };
}
