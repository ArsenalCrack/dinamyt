'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  cargarCatalogoGestion,
  copiarListaGrados,
  usarListaGrados,
  type CatalogoGradosDatos,
  type ListaGrados,
} from '@/lib/catalogo';
import { enlaceSeguro } from '@/lib/catalogo-borrador';
import { extraerError } from '@/lib/api';
import { useI18n, type ClaveTexto } from '@/lib/i18n';
import { Cargando } from '@/components/Cargando';
import { Cinturon } from '@/components/Cinturon';
import { useConfirmar } from '@/components/Confirmar';
import { EditorLista } from '@/components/EditorLista';
import { MensajeVivo } from '@/components/MensajeVivo';
import { SelectMenu } from '@/components/SelectMenu';
import styles from './CatalogoGrados.module.css';

/**
 * Las listas de cinturones de una organización o, sin ella, las plantillas de
 * DINAMYT. Se abre a petición: el padrón y los cobros siguen siendo el centro
 * del panel.
 */
export function CatalogoGrados({ orgId }: { orgId: string | null }) {
  const { t } = useI18n();
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<CatalogoGradosDatos | null>(null);
  const [arteId, setArteId] = useState('');
  const [cargando, setCargando] = useState(false);
  /** Lo que dijo el servidor al no poder cargar; vacío si no dijo nada. */
  const [falloCarga, setFalloCarga] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [editor, setEditor] = useState<ListaGrados | 'nueva' | null>(null);
  const { confirmar, dialogo } = useConfirmar();
  const seccionRef = useRef<HTMLElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  const habiaEditor = useRef(false);
  const enCurso = useRef(false);

  const cargar = useCallback(
    async (conEspera = true) => {
      setCargando(conEspera);
      setFalloCarga(null);
      try {
        const nuevos = await cargarCatalogoGestion(orgId);
        setDatos(nuevos);
        setArteId((actual) =>
          nuevos.arts.some((a) => a.id === actual) ? actual : (nuevos.arts[0]?.id ?? ''),
        );
      } catch (e) {
        setFalloCarga(extraerError(e, ''));
      } finally {
        setCargando(false);
      }
    },
    [orgId],
  );

  useEffect(() => {
    if (abierto) void cargar();
  }, [abierto, cargar]);
  // El editor mide varias pantallas: al abrirlo o cerrarlo se vuelve al principio
  // de la sección. Si no, al guardar la página se encoge y uno acaba en el pie.
  useEffect(() => {
    if (!editor && !habiaEditor.current) return;
    habiaEditor.current = Boolean(editor);
    seccionRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    if (!editor) tituloRef.current?.focus({ preventScroll: true });
  }, [editor]);
  useEffect(() => {
    if (mensaje || error) {
      avisoRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [mensaje, error]);

  function incorporar(lista: ListaGrados) {
    setDatos(
      (antes) =>
        antes && { ...antes, lists: [...antes.lists.filter((l) => l.id !== lista.id), lista] },
    );
  }

  function abrirEditor(lista: ListaGrados | 'nueva') {
    setEditor(lista);
    setError('');
    setMensaje('');
  }

  /** Pregunta, lo hace y cuenta cómo fue. Una cosa cada vez, aunque se pulse dos. */
  async function accion(
    pregunta: { titulo: ClaveTexto; detalle: ClaveTexto; textoOk: ClaveTexto },
    siFalla: ClaveTexto,
    hacer: () => Promise<void>,
  ) {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      const seguro = await confirmar({
        titulo: t(pregunta.titulo),
        detalle: t(pregunta.detalle),
        textoOk: t(pregunta.textoOk),
        textoCancelar: t('comun.cancelar'),
      });
      if (!seguro) return;
      setOcupado(true);
      setError('');
      setMensaje('');
      await hacer();
    } catch (e) {
      setError(extraerError(e, t(siFalla)));
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }

  const copiar = (lista: ListaGrados) =>
    accion(
      { titulo: 'catalog.copiar', detalle: 'catalog.sinCambios', textoOk: 'catalog.copiar' },
      'catalog.errorCopiar',
      async () => {
        const nombre = `${t('catalog.copia')} ${lista.name}`.slice(0, 200);
        const copia = await copiarListaGrados(lista.id, orgId, nombre);
        incorporar(copia);
        setEditor(copia);
        setMensaje(t('catalog.copiaCreada'));
      },
    );

  const usar = (lista: ListaGrados) =>
    accion(
      {
        titulo: orgId ? 'catalog.usarTitulo' : 'catalog.usarTituloAdmin',
        detalle: orgId ? 'catalog.usarDetalle' : 'catalog.usarDetalleAdmin',
        textoOk: 'catalog.usar',
      },
      'catalog.errorUsar',
      async () => {
        const seleccion = await usarListaGrados(orgId, lista);
        setDatos(
          (antes) =>
            antes && {
              ...antes,
              selections: antes.selections.map((s) =>
                s.artId === seleccion.artId ? seleccion : s,
              ),
            },
        );
        setMensaje(t('catalog.usada'));
        // El botón que se pulsó ya no está: esta lista es ahora la que está en uso.
        tituloRef.current?.focus({ preventScroll: true });
      },
    );

  function guardada(lista: ListaGrados) {
    const seEstrena = lista.isPublished && (editor === 'nueva' || !editor?.isPublished);
    incorporar(lista);
    setEditor(null);
    setMensaje(t(seEstrena ? 'catalog.publicado' : 'catalog.guardado'));
    // Publicar en una federación también la pone en uso: se relee cuál quedó.
    void cargar(false);
  }

  const arte = datos?.arts.find((a) => a.id === arteId);
  const enUsoId = datos?.selections.find((s) => s.artId === arteId)?.resolvedListId;
  const listas = (datos?.lists ?? [])
    .filter((l) => l.artId === arteId)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section
      ref={seccionRef}
      className={`card p-5 ${styles.catalogo}`}
      aria-labelledby={`${id}-titulo`}
    >
      <header className={styles.cabecera}>
        <div>
          <h2 id={`${id}-titulo`} ref={tituloRef} tabIndex={-1}>
            {t('catalog.titulo')}
          </h2>
          <p className={styles.descripcion}>
            {t(orgId ? 'catalog.descripcionOrg' : 'catalog.descripcionAdmin')}
          </p>
        </div>
        {!editor && (
          <button
            type="button"
            className="btn btn-outline"
            aria-expanded={abierto}
            aria-controls={`${id}-contenido`}
            onClick={() => setAbierto(!abierto)}
          >
            {t(abierto ? 'catalog.ocultar' : 'catalog.abrir')}
          </button>
        )}
      </header>

      {abierto && (
        <div id={`${id}-contenido`} className={styles.contenido}>
          <div ref={avisoRef}>
            <MensajeVivo
              tono="error"
              texto={error || (falloCarga !== null && (falloCarga || t('catalog.errorCarga')))}
              className="mb-4 text-sm"
            />
            <MensajeVivo tono="ok" texto={mensaje} className="mb-4 text-sm" />
            {falloCarga !== null && !editor && (
              <button
                type="button"
                className="btn btn-outline mb-4"
                disabled={cargando || ocupado}
                onClick={() => void cargar()}
              >
                {t('comun.reintentar')}
              </button>
            )}
          </div>

          {cargando && <Cargando encajado mensaje={t('catalog.cargando')} />}

          {!cargando && datos && !editor && (
            <>
              <div className={styles.barra}>
                <div className={styles.filtro}>
                  <label htmlFor={`${id}-arte`}>{t('catalog.arte')}</label>
                  <SelectMenu
                    id={`${id}-arte`}
                    valor={arteId}
                    disabled={ocupado}
                    etiquetaAria={t('catalog.arte')}
                    opciones={datos.arts.map((a) => ({ valor: a.id, etiqueta: a.name }))}
                    onChange={(valor) => {
                      setArteId(valor);
                      setMensaje('');
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-gold"
                  disabled={ocupado || !arte}
                  onClick={() => abrirEditor('nueva')}
                >
                  {t('catalog.nueva')}
                </button>
              </div>
              {listas.length === 0 && <p className={styles.vacio}>{t('catalog.sinListas')}</p>}
              <ul className={styles.listas}>
                {listas.map((lista) => (
                  <TarjetaLista
                    key={lista.id}
                    lista={lista}
                    propia={lista.ownerOrgId === orgId}
                    enUso={lista.id === enUsoId}
                    disabled={ocupado}
                    onEditar={() => abrirEditor(lista)}
                    onUsar={() => void usar(lista)}
                    onCopiar={() => void copiar(lista)}
                  />
                ))}
              </ul>
            </>
          )}

          {!cargando && editor && arte && (
            <EditorLista
              key={editor === 'nueva' ? 'nueva' : editor.id}
              lista={editor === 'nueva' ? null : editor}
              arte={arte}
              orgId={orgId}
              onCerrar={() => setEditor(null)}
              onGuardado={guardada}
              onRecargar={() => {
                setEditor(null);
                void cargar();
              }}
            />
          )}
        </div>
      )}
      {dialogo}
    </section>
  );
}

/** Una lista del catálogo: de quién es, de dónde sale y qué se puede hacer con ella. */
function TarjetaLista({
  lista,
  propia,
  enUso,
  disabled,
  onEditar,
  onUsar,
  onCopiar,
}: {
  lista: ListaGrados;
  propia: boolean;
  enUso: boolean;
  disabled: boolean;
  onEditar: () => void;
  onUsar: () => void;
  onCopiar: () => void;
}) {
  const { t } = useI18n();
  const url = enlaceSeguro(lista.sourceUrl);
  const duenio =
    lista.ownerOrgId === null
      ? 'catalog.plantilla'
      : propia
        ? 'catalog.propia'
        : 'catalog.organizacion';
  const procedencia = [
    lista.sourceLabel || t('catalog.sinFuente'),
    lista.sourceEdition,
    lista.sourceScope,
  ].filter(Boolean);

  return (
    <li className={styles.lista}>
      <div className={styles.acciones}>
        <span className="badge">{t(duenio)}</span>
        <span className={`badge ${lista.isPublished ? 'badge-ok' : ''}`}>
          {t(lista.isPublished ? 'catalog.publicada' : 'catalog.borrador')}
        </span>
        {enUso && <span className="badge badge-gold">{t('catalog.enUso')}</span>}
      </div>
      <h3>{lista.name}</h3>
      <p className={styles.fuente}>
        {procedencia.join(' · ')}
        {url && (
          <>
            {' · '}
            <a href={url} target="_blank" rel="noreferrer">
              {t('catalog.verFuente')}
            </a>
          </>
        )}
      </p>
      {lista.sourceNotes && (
        <details className={styles.notas}>
          <summary>{t('catalog.notas')}</summary>
          <p>{lista.sourceNotes}</p>
        </details>
      )}
      <ul className={styles.muestra}>
        {lista.grades.slice(0, 6).map((grado) => (
          <li key={grado.id}>
            <Cinturon grado={grado} />
            {grado.name}
          </li>
        ))}
      </ul>
      <p className="mb-3 text-xs text-muted">
        {lista.grades.length} {t(lista.grades.length === 1 ? 'catalog.grado' : 'catalog.grados')}
      </p>
      <div className={styles.acciones}>
        {propia && (
          <button type="button" className="btn btn-outline" disabled={disabled} onClick={onEditar}>
            {t('catalog.editar')}
          </button>
        )}
        {lista.isPublished && !enUso && (
          <button type="button" className="btn btn-outline" disabled={disabled} onClick={onUsar}>
            {t('catalog.usar')}
          </button>
        )}
        <button type="button" className="btn btn-outline" disabled={disabled} onClick={onCopiar}>
          {t('catalog.copiar')}
        </button>
      </div>
    </li>
  );
}
