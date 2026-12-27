'use client';

import { useId } from 'react';
import type {
  ArteCatalogo,
  CatalogoGradosDatos,
  GradoCatalogo,
  ModoCinturones,
} from '@/lib/catalogo';
import { useI18n } from '@/lib/i18n';
import { Cinturon } from '@/components/Cinturon';
import { SelectMenu } from '@/components/SelectMenu';
import styles from './CatalogoGrados.module.css';

/** Las artes que enseña una organización y, en cada una, con qué cinturones. */
export function ArtesQueEnsena({
  datos,
  disabled,
  onElegir,
  onAgregar,
  onQuitar,
}: {
  datos: CatalogoGradosDatos;
  disabled: boolean;
  onElegir: (arte: ArteCatalogo, modo: ModoCinturones, listaId?: string) => void;
  onAgregar: (arte: ArteCatalogo) => void;
  onQuitar: (arte: ArteCatalogo) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const deCada = datos.arts.map((arte) => ({
    arte,
    eleccion: datos.selections.find((s) => s.artId === arte.id),
  }));
  const ensena = deCada.filter(({ eleccion }) => eleccion?.selectionMode);
  const faltan = deCada.filter(({ eleccion }) => !eleccion?.selectionMode);

  return (
    <>
      {ensena.length === 0 && <p className={styles.vacio}>{t('catalog.sinArtes')}</p>}
      <ul className={styles.listas}>
        {ensena.map(({ arte, eleccion }) => {
          const { resolvedListId = null, inheritedListId = null } = eleccion ?? {};
          const enUso = datos.lists.find((l) => l.id === resolvedListId);
          const heredada = datos.lists.find((l) => l.id === inheritedListId);
          const deQuien = heredada?.ownerOrgId ? 'catalog.laHeredada' : 'catalog.laDeDinamyt';
          return (
            <li key={arte.id} className={styles.lista}>
              <div className={styles.cabecera}>
                <h3>{arte.name}</h3>
                {/* La única no se quita: se cambia agregando antes la otra. */}
                {ensena.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={disabled}
                    aria-label={`${t('catalog.quitarArte')}: ${arte.name}`}
                    onClick={() => onQuitar(arte)}
                  >
                    {t('catalog.quitarArte')}
                  </button>
                )}
              </div>
              <div className={styles.filtro}>
                <label htmlFor={`${id}-${arte.slug}`}>{t('catalog.cinturones')}</label>
                <SelectMenu
                  id={`${id}-${arte.slug}`}
                  valor={!enUso ? 'none' : enUso === heredada ? 'inherit' : enUso.id}
                  disabled={disabled}
                  etiquetaAria={`${t('catalog.cinturones')}: ${arte.name}`}
                  opciones={[
                    ...(heredada
                      ? [{ valor: 'inherit', etiqueta: `${t(deQuien)}: ${heredada.name}` }]
                      : []),
                    ...datos.lists
                      .filter((l) => l.artId === arte.id && l.isPublished && l !== heredada)
                      .map((l) => ({ valor: l.id, etiqueta: l.name })),
                    { valor: 'none', etiqueta: t('catalog.sinCinturones') },
                  ]}
                  onChange={(valor) =>
                    valor === 'inherit' || valor === 'none'
                      ? onElegir(arte, valor)
                      : onElegir(arte, 'list', valor)
                  }
                />
              </div>
              {enUso && <MuestraCinturones grados={enUso.grades} />}
            </li>
          );
        })}
      </ul>
      {faltan.length > 0 && (
        <div className={`${styles.sumar} mt-4`} role="group" aria-labelledby={`${id}-agregar`}>
          <span id={`${id}-agregar`} className="text-sm text-muted">
            {t('catalog.agregarArte')}
          </span>
          {faltan.map(({ arte }) => (
            <button
              key={arte.id}
              type="button"
              className="btn btn-outline btn-sm"
              disabled={disabled}
              onClick={() => onAgregar(arte)}
            >
              + {arte.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Los primeros cinturones de una lista, y cuántos son en total. */
export function MuestraCinturones({ grados }: { grados: GradoCatalogo[] }) {
  const { t } = useI18n();
  return (
    <>
      <ul className={styles.muestra}>
        {grados.slice(0, 6).map((grado) => (
          <li key={grado.id}>
            <Cinturon grado={grado} />
            {grado.name}
          </li>
        ))}
      </ul>
      <p className="mb-3 text-xs text-muted">
        {grados.length} {t(grados.length === 1 ? 'catalog.grado' : 'catalog.grados')}
      </p>
    </>
  );
}
