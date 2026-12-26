'use client';

import api from './api';

export type FamiliaGrado = 'local' | 'kup' | 'kyu' | 'gup' | 'poom' | 'dan';
export type PatronCinturon = 'solid' | 'stripe' | 'tip' | 'bicolor' | 'bands';
export type GrupoCompetencia = 'BLANCO' | 'PRINCIPIANTE' | 'INTERMEDIO' | 'AVANZADO' | 'NEGRO';

export interface ArteCatalogo {
  id: string;
  slug: string;
  name: string;
}

export interface GradoCatalogo {
  id: string;
  name: string;
  family: FamiliaGrado;
  number: number | null;
  /** Siempre `#rrggbb`: es lo único que admite el servidor. */
  color: string;
  secondaryColor: string | null;
  pattern: PatronCinturon;
  competitionGroup: GrupoCompetencia | null;
}

/** Los textos de una lista, que quien la mantiene puede cambiar. */
interface FichaLista {
  name: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceEdition: string | null;
  sourceScope: string | null;
  sourceNotes: string | null;
}

export interface ListaGrados extends FichaLista {
  id: string;
  artId: string;
  /** `null` si es una plantilla de DINAMYT. */
  ownerOrgId: string | null;
  isPublished: boolean;
  revision: number;
  /** Del inicial al más alto. */
  grades: GradoCatalogo[];
}

/**
 * Qué lista está en uso en un arte: en una organización, la que heredan sus
 * clubes; en las plantillas, la de quien no ha elegido otra.
 */
export interface SeleccionArte {
  artId: string;
  resolvedListId: string | null;
}

export interface CatalogoGradosDatos {
  arts: ArteCatalogo[];
  lists: ListaGrados[];
  selections: SeleccionArte[];
}

/** Lo que se guarda. El puesto de cada grado es su sitio en `grades`. */
export interface CambiosListaGrados extends FichaLista {
  isPublished: boolean;
  grades: (Omit<GradoCatalogo, 'id'> & { id?: string })[];
}

/** El arte y el dueño se fijan al crear la lista: al editarla, la API los rechaza. */
export interface NuevaListaGrados extends CambiosListaGrados {
  artId: string;
  ownerOrgId: string | null;
}

/** Sin organización, las plantillas de DINAMYT. */
export async function cargarCatalogoGestion(orgId: string | null): Promise<CatalogoGradosDatos> {
  const ruta = orgId ? `/catalog/organizations/${encodeURIComponent(orgId)}` : '/catalog/admin';
  return (await api.get<CatalogoGradosDatos>(ruta)).data;
}

export async function crearListaGrados(datos: NuevaListaGrados): Promise<ListaGrados> {
  return (await api.post<ListaGrados>('/catalog/lists', datos)).data;
}

export async function guardarListaGrados(
  id: string,
  revision: number,
  datos: CambiosListaGrados,
): Promise<ListaGrados> {
  return (
    await api.put<ListaGrados>(`/catalog/lists/${encodeURIComponent(id)}`, { ...datos, revision })
  ).data;
}

export async function copiarListaGrados(
  sourceListId: string,
  ownerOrgId: string | null,
  name: string,
): Promise<ListaGrados> {
  return (await api.post<ListaGrados>('/catalog/lists/copy', { sourceListId, ownerOrgId, name }))
    .data;
}

export async function usarListaGrados(
  orgId: string | null,
  lista: ListaGrados,
): Promise<SeleccionArte> {
  const arte = encodeURIComponent(lista.artId);
  if (!orgId) {
    const ruta = `/catalog/arts/${arte}/default-list`;
    return (await api.put<SeleccionArte>(ruta, { gradeListId: lista.id })).data;
  }
  const ruta = `/catalog/organizations/${encodeURIComponent(orgId)}/arts/${arte}`;
  return (await api.put<SeleccionArte>(ruta, { selectionMode: 'list', gradeListId: lista.id }))
    .data;
}
