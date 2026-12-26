export interface CatalogListReference {
  id: string;
  artId: string;
  ownerOrgId: string | null;
  isPublished: boolean;
}

export interface CatalogArtSelection {
  orgId: string;
  artId: string;
  selectionMode: string;
  gradeListId: string | null;
}

export interface ResolvedCatalogSelection {
  artId: string;
  selectionMode: 'inherit' | 'list' | 'none';
  gradeListId: string | null;
  resolvedListId: string | null;
  ownerOrgId: string | null;
  inherited: boolean;
  source: 'own' | 'ancestor' | 'template' | 'none';
}

/** La cadena llega validada y empieza por la organización consultada. */
export function resolveCatalogSelection(
  artId: string,
  chain: readonly string[],
  selections: readonly CatalogArtSelection[],
  lists: readonly CatalogListReference[],
): ResolvedCatalogSelection {
  const own = selections.find((s) => s.orgId === chain[0] && s.artId === artId);
  const result: ResolvedCatalogSelection = {
    artId,
    selectionMode: (own?.selectionMode ??
      'inherit') as ResolvedCatalogSelection['selectionMode'],
    gradeListId: own?.gradeListId ?? null,
    resolvedListId: null,
    ownerOrgId: null,
    inherited: false,
    source: 'none',
  };
  if (own?.selectionMode === 'none') return result;
  const available = lists.filter(
    (list) => list.artId === artId && list.isPublished,
  );
  for (let index = 0; index < chain.length; index++) {
    const selection = selections.find(
      (s) => s.orgId === chain[index] && s.artId === artId,
    );
    // «Sin cinturones» también se hereda; no resucitar una plantilla por encima.
    if (selection?.selectionMode === 'none')
      return {
        ...result,
        inherited: index > 0,
        ownerOrgId: index > 0 ? chain[index] : null,
      };
    if (selection?.selectionMode !== 'list') continue;
    const list = available.find(
      (candidate) =>
        candidate.id === selection.gradeListId &&
        (candidate.ownerOrgId === null ||
          chain.slice(index).includes(candidate.ownerOrgId)),
    );
    if (list)
      return {
        ...result,
        resolvedListId: list.id,
        ownerOrgId: list.ownerOrgId,
        inherited:
          index > 0 ||
          (list.ownerOrgId !== null && list.ownerOrgId !== chain[0]),
        source:
          list.ownerOrgId === null
            ? 'template'
            : list.ownerOrgId === chain[0]
              ? 'own'
              : 'ancestor',
      };
  }
  // El orden de listas es estable (creación + id); no se elige por nombre editable.
  const fallback = available.find((list) => list.ownerOrgId === null);
  return fallback
    ? {
        ...result,
        resolvedListId: fallback.id,
        source: 'template',
        inherited: true,
      }
    : result;
}
