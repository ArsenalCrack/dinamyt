'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import {
  crearListaGrados,
  guardarListaGrados,
  type ArteCatalogo,
  type ListaGrados,
} from '@/lib/catalogo';
import {
  aBorrador,
  aCambios,
  gradoNuevo,
  MAX_GRADOS,
  moverGrado,
  revisarBorrador,
  type CamposLista,
  type GradoBorrador,
} from '@/lib/catalogo-borrador';
import { extraerError } from '@/lib/api';
import { useI18n, type ClaveTexto } from '@/lib/i18n';
import { Campo } from '@/components/Campo';
import { useConfirmar } from '@/components/Confirmar';
import { EditorGrado } from '@/components/EditorGrado';
import { MensajeVivo } from '@/components/MensajeVivo';
import styles from './CatalogoGrados.module.css';

const FICHA: { clave: keyof CamposLista; etiqueta: ClaveTexto; max: number; tipo?: 'url' }[] = [
  { clave: 'name', etiqueta: 'catalog.nombre', max: 200 },
  { clave: 'sourceLabel', etiqueta: 'catalog.fuente', max: 200 },
  { clave: 'sourceUrl', etiqueta: 'catalog.fuenteUrl', max: 2048, tipo: 'url' },
  { clave: 'sourceEdition', etiqueta: 'catalog.fuenteEdicion', max: 100 },
  { clave: 'sourceScope', etiqueta: 'catalog.alcance', max: 200 },
];

/** Crear o editar una lista de cinturones. Nada se guarda hasta que se pide. */
export function EditorLista({
  lista,
  arte,
  orgId,
  publicarDetalle,
  onCerrar,
  onGuardado,
  onRecargar,
}: {
  /** `null`: una lista nueva. */
  lista: ListaGrados | null;
  arte: ArteCatalogo;
  /** De quién es la lista; `null` si es una plantilla de DINAMYT. */
  orgId: string | null;
  /** Qué pasa al publicarla: no es lo mismo en un club que en una federación. */
  publicarDetalle: ClaveTexto;
  onCerrar: () => void;
  onGuardado: (lista: ListaGrados) => void;
  onRecargar: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const nombreRef = useRef<HTMLInputElement>(null);
  const [inicial] = useState(() => aBorrador(lista));
  const [campos, setCampos] = useState(inicial.campos);
  const [grados, setGrados] = useState(inicial.grados);
  const [gradoAbierto, setGradoAbierto] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, ClaveTexto>>({});
  const [error, setError] = useState('');
  const [conflicto, setConflicto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const nuevos = useRef(0);
  const { confirmar, dialogo } = useConfirmar();
  const publicada = lista?.isPublished ?? false;
  const conGrupos = arte.slug === 'hapkido';
  const sucio = JSON.stringify(inicial) !== JSON.stringify({ campos, grados });

  useEffect(() => {
    nombreRef.current?.focus();
  }, []);
  useEffect(() => {
    if (!sucio) return;
    const proteger = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', proteger);
    return () => window.removeEventListener('beforeunload', proteger);
  }, [sucio]);

  const textoDe = (campo: string) => (errores[campo] ? t(errores[campo]) : undefined);

  /** Quita el aviso de lo que se está corrigiendo; los demás se quedan. */
  function olvidarErrores(sobra: (campo: string) => boolean) {
    setErrores((antes) =>
      Object.fromEntries(Object.entries(antes).filter(([campo]) => !sobra(campo))),
    );
  }

  function cambiarCampo(clave: keyof CamposLista, valor: string) {
    setCampos((antes) => ({ ...antes, [clave]: valor }));
    olvidarErrores((campo) => campo === clave);
  }

  function cambiarGrado(clave: string, cambios: Partial<GradoBorrador>) {
    setGrados((antes) => antes.map((g) => (g.clave === clave ? { ...g, ...cambios } : g)));
    olvidarErrores((campo) => campo.startsWith(`${clave}.`));
  }

  function agregar() {
    if (grados.length >= MAX_GRADOS) {
      setError(t('catalog.errorMaxGrados'));
      return;
    }
    const clave = `nuevo-${nuevos.current++}`;
    setGrados((antes) => [...antes, gradoNuevo(clave)]);
    setGradoAbierto(clave);
  }

  async function retirar({ clave, name }: GradoBorrador) {
    const seguro = await confirmar({
      titulo: t('catalog.retirarTitulo'),
      detalle: (
        <>
          {name && <p className="mb-2 font-semibold">{name}</p>}
          {t('catalog.retirarDetalle')}
        </>
      ),
      textoOk: t('catalog.retirar'),
      textoCancelar: t('comun.cancelar'),
      tono: 'peligro',
    });
    if (!seguro) return;
    setGrados((antes) => antes.filter((g) => g.clave !== clave));
    olvidarErrores((campo) => campo.startsWith(`${clave}.`));
  }

  async function salir(despues: () => void) {
    const seguro =
      !sucio ||
      (await confirmar({
        titulo: t('catalog.descartarTitulo'),
        detalle: t('catalog.descartarDetalle'),
        textoOk: t('catalog.descartar'),
        textoCancelar: t('comun.cancelar'),
        tono: 'peligro',
      }));
    if (seguro) despues();
  }

  function confirmarPublicar() {
    if (publicada) {
      return confirmar({
        titulo: t('catalog.actualizarTitulo'),
        detalle: t('catalog.actualizarDetalle'),
        textoOk: t('catalog.guardar'),
        textoCancelar: t('comun.cancelar'),
      });
    }
    return confirmar({
      titulo: t('catalog.publicarTitulo'),
      detalle: t(publicarDetalle),
      textoOk: t('catalog.publicar'),
      textoCancelar: t('comun.cancelar'),
    });
  }

  /** `true` si se puede guardar; si no, lo señala y lleva hasta el primero. */
  function revisar(publicar: boolean) {
    const fallos = revisarBorrador({ campos, grados });
    setErrores(fallos);
    setError('');
    setConflicto(false);
    const [primero] = Object.keys(fallos);
    if (primero) {
      if (primero.includes('.')) setGradoAbierto(primero.split('.')[0]);
      setError(t('catalog.revisarCampos'));
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return false;
    }
    if (publicar && !grados.length) {
      setError(t('catalog.errorGrados'));
      formRef.current?.querySelector<HTMLElement>('[data-agregar]')?.focus();
      return false;
    }
    return true;
  }

  async function guardar(publicar: boolean) {
    if (guardandoRef.current || !revisar(publicar)) return;
    guardandoRef.current = true;
    try {
      if (publicar && !(await confirmarPublicar())) return;
      setGuardando(true);
      const cambios = aCambios({ campos, grados }, { publicar, conGrupos });
      onGuardado(
        lista
          ? await guardarListaGrados(lista.id, lista.revision, cambios)
          : await crearListaGrados({ ...cambios, artId: arte.id, ownerOrgId: orgId }),
      );
    } catch (e) {
      // 409: alguien guardó esta lista mientras se editaba.
      setConflicto(axios.isAxiosError(e) && e.response?.status === 409);
      setError(extraerError(e, t('catalog.errorGuardar')));
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    void guardar(publicada);
  }

  return (
    <form ref={formRef} className={styles.editor} onSubmit={enviar} noValidate>
      <fieldset disabled={guardando}>
        <div className={styles.cabecera}>
          <div>
            <p className="eyebrow mb-1">{arte.name}</p>
            <h3>{t(lista ? 'catalog.edicion' : 'catalog.creacion')}</h3>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => void salir(onCerrar)}>
            {t('comun.cancelar')}
          </button>
        </div>

        <div className={styles.campos}>
          {FICHA.map(({ clave, etiqueta, max, tipo }) => (
            <Campo
              key={clave}
              htmlFor={`${id}-${clave}`}
              etiqueta={t(etiqueta)}
              pista={clave !== 'name' ? t('catalog.opcional') : undefined}
              error={textoDe(clave)}
            >
              <input
                id={`${id}-${clave}`}
                ref={clave === 'name' ? nombreRef : undefined}
                type={tipo ?? 'text'}
                autoComplete="off"
                maxLength={max}
                value={campos[clave]}
                aria-invalid={Boolean(errores[clave])}
                onChange={(e) => cambiarCampo(clave, e.target.value)}
              />
            </Campo>
          ))}
          <div className={styles.completo}>
            <Campo
              htmlFor={`${id}-notas`}
              etiqueta={t('catalog.notas')}
              pista={t('catalog.opcional')}
            >
              <textarea
                id={`${id}-notas`}
                maxLength={4000}
                autoComplete="off"
                value={campos.sourceNotes}
                onChange={(e) => cambiarCampo('sourceNotes', e.target.value)}
              />
            </Campo>
          </div>
        </div>

        <div className={`${styles.cabecera} mt-6`}>
          <div>
            <h4 className="font-semibold">{t('catalog.orden')}</h4>
            <p className={styles.descripcion}>{t('catalog.ordenPista')}</p>
          </div>
          <button type="button" data-agregar className="btn btn-outline" onClick={agregar}>
            {t('catalog.agregar')}
          </button>
        </div>
        {!grados.length && <p className={styles.vacio}>{t('catalog.sinGrados')}</p>}
        <ol className={styles.grados}>
          {grados.map((grado, indice) => (
            <EditorGrado
              key={grado.clave}
              grado={grado}
              puesto={indice + 1}
              total={grados.length}
              conGrupos={conGrupos}
              abierto={gradoAbierto === grado.clave}
              errores={{
                name: textoDe(`${grado.clave}.name`),
                numero: textoDe(`${grado.clave}.numero`),
              }}
              disabled={guardando}
              onAbrir={() =>
                setGradoAbierto((antes) => (antes === grado.clave ? null : grado.clave))
              }
              onCambiar={(cambios) => cambiarGrado(grado.clave, cambios)}
              onMover={(salto) => setGrados((antes) => moverGrado(antes, indice, salto))}
              onRetirar={() => void retirar(grado)}
            />
          ))}
        </ol>
        {!conGrupos && <p className={styles.descripcion}>{t('catalog.competenciaPendiente')}</p>}

        <div className={styles.pie}>
          <div className={styles.acciones}>
            <button type="submit" className="btn btn-gold">
              {t(
                guardando
                  ? 'catalog.guardando'
                  : publicada
                    ? 'catalog.guardar'
                    : 'catalog.guardarBorrador',
              )}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void guardar(!publicada)}
            >
              {t(publicada ? 'catalog.despublicar' : 'catalog.publicar')}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => void salir(onCerrar)}>
              {t('comun.cancelar')}
            </button>
          </div>
          <MensajeVivo tono="error" texto={error} className="mt-3 text-sm" />
          {conflicto && (
            <>
              <p className={styles.descripcion}>{t('catalog.conflicto')}</p>
              <button
                type="button"
                className="btn btn-outline mt-3"
                onClick={() => void salir(onRecargar)}
              >
                {t('catalog.recargar')}
              </button>
            </>
          )}
        </div>
      </fieldset>
      {dialogo}
    </form>
  );
}
