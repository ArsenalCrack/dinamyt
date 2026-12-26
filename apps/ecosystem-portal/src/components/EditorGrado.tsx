'use client';

import { useEffect, useId, useRef } from 'react';
import type { FamiliaGrado, GrupoCompetencia, PatronCinturon } from '@/lib/catalogo';
import type { GradoBorrador } from '@/lib/catalogo-borrador';
import { useI18n, type ClaveTexto } from '@/lib/i18n';
import { Campo } from '@/components/Campo';
import { Cinturon } from '@/components/Cinturon';
import { SelectMenu } from '@/components/SelectMenu';
import styles from './CatalogoGrados.module.css';

const FAMILIAS: Record<FamiliaGrado, ClaveTexto> = {
  local: 'catalog.familiaLocal',
  kup: 'catalog.familiaKup',
  kyu: 'catalog.familiaKyu',
  gup: 'catalog.familiaGup',
  poom: 'catalog.familiaPoom',
  dan: 'catalog.familiaDan',
};
const PATRONES: Record<PatronCinturon, ClaveTexto> = {
  solid: 'catalog.patronSolid',
  stripe: 'catalog.patronStripe',
  tip: 'catalog.patronTip',
  bicolor: 'catalog.patronBicolor',
  bands: 'catalog.patronBands',
};
const GRUPOS: Record<GrupoCompetencia, ClaveTexto> = {
  BLANCO: 'catalog.grupoBlanco',
  PRINCIPIANTE: 'catalog.grupoPrincipiante',
  INTERMEDIO: 'catalog.grupoIntermedio',
  AVANZADO: 'catalog.grupoAvanzado',
  NEGRO: 'catalog.grupoNegro',
};

/** Un grado de la lista: su renglón, con las flechas, y sus campos al abrirlo. */
export function EditorGrado({
  grado,
  puesto,
  total,
  conGrupos,
  abierto,
  errores,
  disabled,
  onAbrir,
  onCambiar,
  onMover,
  onRetirar,
}: {
  grado: GradoBorrador;
  /** Su sitio en la lista, desde 1. */
  puesto: number;
  total: number;
  /** Si el arte tiene reglamento de competencia, y por tanto grupos. */
  conGrupos: boolean;
  abierto: boolean;
  errores: { name?: string; numero?: string };
  disabled: boolean;
  onAbrir: () => void;
  onCambiar: (cambios: Partial<GradoBorrador>) => void;
  onMover: (salto: 1 | -1) => void;
  onRetirar: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const nombreRef = useRef<HTMLInputElement>(null);
  const nombre = grado.name || t('catalog.gradoNuevo');
  const opciones = <T extends string>(textos: Record<T, ClaveTexto>) =>
    (Object.keys(textos) as T[]).map((valor) => ({ valor, etiqueta: t(textos[valor]) }));

  // Al montarse: el que se acaba de añadir llega abierto y se empieza por su nombre.
  useEffect(() => {
    if (!grado.id) nombreRef.current?.focus();
  }, []);

  return (
    <li className={styles.grado}>
      <div className={styles.fila}>
        <span className={styles.numero} aria-hidden="true">
          {puesto}
        </span>
        <Cinturon grado={grado} />
        <strong className={styles.nombreGrado}>{nombre}</strong>
        <div className={styles.ordenar}>
          <button
            type="button"
            className="btn btn-outline"
            disabled={puesto === 1}
            aria-label={`${t('catalog.subir')}: ${nombre}`}
            onClick={() => onMover(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={puesto === total}
            aria-label={`${t('catalog.bajar')}: ${nombre}`}
            onClick={() => onMover(1)}
          >
            ↓
          </button>
        </div>
        <button
          type="button"
          className={`btn btn-outline ${styles.editarGrado}`}
          aria-expanded={abierto}
          aria-controls={`${id}-detalle`}
          aria-label={`${t(abierto ? 'catalog.cerrarGrado' : 'catalog.editarGrado')}: ${nombre}`}
          onClick={onAbrir}
        >
          {t(abierto ? 'catalog.cerrarGrado' : 'catalog.editarGrado')}
        </button>
      </div>

      {abierto && (
        <div id={`${id}-detalle`} className={styles.detalleGrado}>
          <div className={styles.campos}>
            <Campo
              htmlFor={`${id}-nombre`}
              etiqueta={t('catalog.gradoNombre')}
              error={errores.name}
            >
              <input
                id={`${id}-nombre`}
                ref={nombreRef}
                maxLength={50}
                autoComplete="off"
                value={grado.name}
                aria-invalid={Boolean(errores.name)}
                onChange={(e) => onCambiar({ name: e.target.value })}
              />
            </Campo>
            <Campo htmlFor={`${id}-familia`} etiqueta={t('catalog.familia')}>
              <SelectMenu
                id={`${id}-familia`}
                valor={grado.family}
                disabled={disabled}
                etiquetaAria={t('catalog.familia')}
                opciones={opciones(FAMILIAS)}
                onChange={(valor) => onCambiar({ family: valor as FamiliaGrado })}
              />
            </Campo>
            <Campo
              htmlFor={`${id}-numero`}
              etiqueta={t('catalog.numero')}
              pista={t('catalog.opcional')}
              error={errores.numero}
            >
              <input
                id={`${id}-numero`}
                type="number"
                min={1}
                max={100}
                step={1}
                autoComplete="off"
                value={grado.numero}
                aria-invalid={Boolean(errores.numero)}
                onChange={(e) => onCambiar({ numero: e.target.value })}
              />
            </Campo>
            <Campo htmlFor={`${id}-patron`} etiqueta={t('catalog.patron')}>
              <SelectMenu
                id={`${id}-patron`}
                valor={grado.pattern}
                disabled={disabled}
                etiquetaAria={t('catalog.patron')}
                opciones={opciones(PATRONES)}
                onChange={(valor) =>
                  onCambiar({
                    pattern: valor as PatronCinturon,
                    secondaryColor: valor === 'solid' ? null : (grado.secondaryColor ?? '#000000'),
                  })
                }
              />
            </Campo>
            <Campo htmlFor={`${id}-color`} etiqueta={t('catalog.color')}>
              <div className={styles.color}>
                <input
                  id={`${id}-color`}
                  type="color"
                  value={grado.color}
                  onChange={(e) => onCambiar({ color: e.target.value })}
                />
                <Cinturon grado={grado} />
              </div>
            </Campo>
            {grado.secondaryColor !== null && (
              <Campo htmlFor={`${id}-segundo`} etiqueta={t('catalog.segundoColor')}>
                <div className={styles.color}>
                  <input
                    id={`${id}-segundo`}
                    type="color"
                    value={grado.secondaryColor}
                    onChange={(e) => onCambiar({ secondaryColor: e.target.value })}
                  />
                </div>
              </Campo>
            )}
            {conGrupos && (
              <Campo htmlFor={`${id}-grupo`} etiqueta={t('catalog.grupo')}>
                <SelectMenu
                  id={`${id}-grupo`}
                  valor={grado.competitionGroup ?? ''}
                  disabled={disabled}
                  etiquetaAria={t('catalog.grupo')}
                  opciones={[{ valor: '', etiqueta: t('catalog.sinGrupo') }, ...opciones(GRUPOS)]}
                  onChange={(valor) =>
                    onCambiar({ competitionGroup: (valor || null) as GrupoCompetencia | null })
                  }
                />
              </Campo>
            )}
          </div>
          <div className="mt-4">
            <button type="button" className="btn btn-danger" onClick={onRetirar}>
              {t('catalog.retirar')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
