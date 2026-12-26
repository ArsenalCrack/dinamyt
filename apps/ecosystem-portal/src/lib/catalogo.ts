'use client';

import api from './api';

export type FamiliaGrado = 'local' | 'kup' | 'kyu' | 'gup' | 'poom' | 'dan';
export type PatronCinturon = 'solid' | 'stripe' | 'tip' | 'bicolor' | 'bands';
export type GrupoCompetencia = 'BLANCO' | 'PRINCIPIANTE' | 'INTERMEDIO' | 'AVANZADO' | 'NEGRO';

export interface ArteCatalogo {
  id: string;
  slug: string;
  name: string;
  competitionEnabled: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface GradoCatalogo {
  id: string;
  sortOrder: number;
  name: string;
  family: FamiliaGrado;
  number: number | null;
  color: string;
  secondaryColor: string | null;
  pattern: PatronCinturon;
  competitionGroup: GrupoCompetencia | null;
  isActive: boolean;
}

export interface ListaGrados {
  id: string;
  artId: string;
  ownerOrgId: string | null;
  sourceListId: string | null;
  name: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceEdition: string | null;
  sourceScope: string | null;
  sourceNotes: string | null;
  isPublished: boolean;
  revision: number;
  grades: GradoCatalogo[];
}

/** Qué lista vale en una organización para un arte: la que heredan sus clubes. */
export interface SeleccionArte {
  artId: string;
  resolvedListId: string | null;
}

export interface CatalogoGradosDatos {
  arts: ArteCatalogo[];
  lists: ListaGrados[];
  /** Solo al mirar una organización; las plantillas no son de ninguna. */
  selections?: SeleccionArte[];
}

export interface CambiosListaGrados {
  name: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceEdition: string | null;
  sourceScope: string | null;
  sourceNotes: string | null;
  isPublished: boolean;
  grades: (Omit<GradoCatalogo, 'id' | 'isActive'> & { id?: string })[];
}

/** El arte y el dueño se fijan al crear la lista: al editarla, la API los rechaza. */
export interface NuevaListaGrados extends CambiosListaGrados {
  artId: string;
  ownerOrgId: string | null;
}

export async function cargarCatalogoGestion(orgId?: string): Promise<CatalogoGradosDatos> {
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
  return (await api.put<ListaGrados>(`/catalog/lists/${encodeURIComponent(id)}`, { ...datos, revision })).data;
}

export async function copiarListaGrados(
  sourceListId: string,
  ownerOrgId: string | null,
  name: string,
): Promise<ListaGrados> {
  return (await api.post<ListaGrados>('/catalog/lists/copy', { sourceListId, ownerOrgId, name })).data;
}

export async function usarListaGrados(orgId: string, lista: ListaGrados): Promise<SeleccionArte> {
  const ruta = `/catalog/organizations/${encodeURIComponent(orgId)}/arts/${encodeURIComponent(lista.artId)}`;
  return (await api.put<SeleccionArte>(ruta, { selectionMode: 'list', gradeListId: lista.id })).data;
}
