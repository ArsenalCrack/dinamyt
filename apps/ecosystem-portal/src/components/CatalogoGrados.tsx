'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  cargarCatalogoGestion,
  copiarListaGrados,
  dejarDeEnsenar,
  elegirCinturones,
  usarListaGrados,
  type ArteCatalogo,
  type CatalogoGradosDatos,
  type ListaGrados,
  type ModoCinturones,
  type SeleccionArte,
} from '@/lib/catalogo';
import { enlaceSeguro } from '@/lib/catalogo-borrador';
import { extraerError } from '@/lib/api';
import { useI18n, type ClaveTexto } from '@/lib/i18n';
import { ArtesQueEnsena, MuestraCinturones } from '@/components/ArtesQueEnsena';
import { Cargando } from '@/components/Cargando';
import { useConfirmar } from '@/components/Confirmar';
import { EditorLista } from '@/components/EditorLista';
import { MensajeVivo } from '@/components/MensajeVivo';
import { SelectMenu } from '@/components/SelectMenu';
import styles from './CatalogoGrados.module.css';

/** De quién es lo que se está tocando. Cambia lo que se explica en cada paso. */
const TEXTOS = {
  plantillas: {
    descripcion: 'catalog.descripcionAdmin',
    usarTitulo: 'catalog.usarTituloAdmin',
    usarDetalle: 'catalog.usarDetalleAdmin',
    publicarDetalle: 'catalog.publicarDetalleAdmin',
  },
  federacion: {
    descripcion: 'catalog.descripcionOrg',
    usarTitulo: 'catalog.usarTitulo',
    usarDetalle: 'catalog.usarDetalle',
    publicarDetalle: 'catalog.publicarDetalleOrg',
  },
  club: {
    descripcion: 'catalog.descripcionClub',
    usarTitulo: 'catalog.usarTituloClub',
    usarDetalle: 'catalog.usarDetalleClub',
    publicarDetalle: 'catalog.publicarDetalleClub',
  },
} satisfies Record<string, Record<string, ClaveTexto>>;

/**
 * Qué artes enseña una organización y con qué cinturones; o, sin organización,
 * las plantillas de DINAMYT. Las listas se abren a petición: el padrón y los
 * cobros siguen siendo el centro del panel.
 */
export function CatalogoGrados({
  orgId,
  ambito,
}: {
  orgId: string | null;
  ambito: keyof typeof TEXTOS;
}) {
  const { t } = useI18n();
  const textos = TEXTOS[ambito];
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
        setDatos(await cargarCatalogoGestion(orgId));
      } catch (e) {
        setFalloCarga(extraerError(e, ''));
      } finally {
        setCargando(false);
      }
    },
    [orgId],
  );

  // Las artes de una organización se ven siempre; las plantillas, al abrirlas.
  const aLaVista = abierto || Boolean(orgId);
  useEffect(() => {
    if (aLaVista) void cargar();
  }, [aLaVista, cargar]);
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

  function anotar(seleccion: SeleccionArte) {
    setDatos(
      (antes) =>
        antes && {
          ...antes,
          selections: antes.selections.map((s) => (s.artId === seleccion.artId ? seleccion : s)),
        },
    );
  }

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
    pregunta: {
      titulo: ClaveTexto;
      detalle: ClaveTexto;
      textoOk: ClaveTexto;
      /** De qué arte se habla, si la pregunta no lo dice. */
      arte?: string;
    } | null,
    siFalla: ClaveTexto,
    hacer: () => Promise<void>,
  ) {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      const seguro =
        !pregunta ||
        (await confirmar({
          titulo: t(pregunta.titulo),
          detalle: (
            <>
              {pregunta.arte && <p className="mb-2 font-semibold">{pregunta.arte}</p>}
              {t(pregunta.detalle)}
            </>
          ),
          textoOk: t(pregunta.textoOk),
          textoCancelar: t('comun.cancelar'),
        }));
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
      { titulo: textos.usarTitulo, detalle: textos.usarDetalle, textoOk: 'catalog.usar' },
      'catalog.errorUsar',
      async () => {
        anotar(await usarListaGrados(orgId, lista));
        setMensaje(t('catalog.usada'));
        // El botón que se pulsó ya no está: esta lista es ahora la que está en uso.
        tituloRef.current?.focus({ preventScroll: true });
      },
    );

  const elegir = (arte: ArteCatalogo, modo: ModoCinturones, listaId?: string) =>
    accion(
      modo === 'none'
        ? {
            arte: arte.name,
            titulo: 'catalog.ningunaTitulo',
            detalle: 'catalog.ningunaDetalle',
            textoOk: 'catalog.ninguna',
          }
        : {
            arte: arte.name,
            titulo: textos.usarTitulo,
            detalle: textos.usarDetalle,
            textoOk: 'catalog.usar',
          },
      'catalog.errorUsar',
      async () => {
        anotar(await elegirCinturones(orgId!, arte.id, modo, listaId));
        setMensaje(t(modo === 'none' ? 'catalog.ningunaPuesta' : 'catalog.usada'));
      },
    );

  const agregar = (arte: ArteCatalogo) =>
    accion(null, 'catalog.errorArtes', async () => {
      // Un arte que vuelve recupera su lista propia. Con varias publicadas no
      // se adivina cuál era: empieza en la que hereda.
      const propias = datos!.lists.filter(
        (l) => l.artId === arte.id && l.ownerOrgId === orgId && l.isPublished,
      );
      const suya = propias.length === 1 ? propias[0].id : undefined;
      anotar(await elegirCinturones(orgId!, arte.id, suya ? 'list' : 'inherit', suya));
      setMensaje(`${t('catalog.arteAgregada')} ${arte.name}.`);
      tituloRef.current?.focus({ preventScroll: true });
    });

  const quitar = (arte: ArteCatalogo) =>
    accion(
      {
        arte: arte.name,
        titulo: 'catalog.quitarArteTitulo',
        detalle:
          ambito === 'club' ? 'catalog.quitarArteDetalleClub' : 'catalog.quitarArteDetalleOrg',
        textoOk: 'catalog.quitarArte',
      },
      'catalog.errorArtes',
      async () => {
        anotar(await dejarDeEnsenar(orgId!, arte.id));
        setMensaje(`${t('catalog.arteQuitada')} ${arte.name}.`);
        tituloRef.current?.focus({ preventScroll: true });
      },
    );

  function guardada(lista: ListaGrados) {
    const seEstrena = lista.isPublished && (editor === 'nueva' || !editor?.isPublished);
    incorporar(lista);
    setEditor(null);
    setMensaje(t(seEstrena ? 'catalog.publicado' : 'catalog.guardado'));
    // En una organización, publicar también la pone en uso: se relee cuál quedó.
    void cargar(false);
  }

  const eleccionDe = (id?: string) => datos?.selections.find((s) => s.artId === id);
  // Una organización solo toca las listas de lo que enseña.
  const artes = (datos?.arts ?? []).filter((a) => !orgId || eleccionDe(a.id)?.selectionMode);
  const arte = artes.find((a) => a.id === arteId) ?? artes[0];
  const enUsoId = eleccionDe(arte?.id)?.resolvedListId;
  const listas = (datos?.lists ?? [])
    .filter((l) => l.artId === arte?.id)
    .sort((a, b) => a.name.localeCompare(b.name));

  const verListas = (
    <button
      type="button"
      className="btn btn-outline"
      aria-expanded={abierto}
      aria-controls={`${id}-contenido`}
      onClick={() => setAbierto(!abierto)}
    >
      {t(
        orgId
          ? abierto
            ? 'catalog.ocultarListas'
            : 'catalog.verListas'
          : abierto
            ? 'catalog.ocultar'
            : 'catalog.abrir',
      )}
    </button>
  );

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
          <p className={styles.descripcion}>{t(textos.descripcion)}</p>
        </div>
        {!orgId && !editor && verListas}
      </header>

      {aLaVista && (
        <div className={styles.contenido}>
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

          {!cargando && datos && !editor && orgId && (
            <>
              <ArtesQueEnsena
                datos={datos}
                disabled={ocupado}
                onElegir={(...eleccion) => void elegir(...eleccion)}
                onAgregar={(a) => void agregar(a)}
                onQuitar={(a) => void quitar(a)}
              />
              {arte && <div className="mt-4">{verListas}</div>}
            </>
          )}

          {!cargando && !editor && arte && abierto && (
            <div id={`${id}-contenido`} className={orgId ? 'mt-5' : undefined}>
              <div className={styles.barra}>
                {artes.length > 1 && (
                  <div className={styles.filtro}>
                    <label htmlFor={`${id}-arte`}>{t('catalog.arte')}</label>
                    <SelectMenu
                      id={`${id}-arte`}
                      valor={arte.id}
                      disabled={ocupado}
                      etiquetaAria={t('catalog.arte')}
                      opciones={artes.map((a) => ({ valor: a.id, etiqueta: a.name }))}
                      onChange={(valor) => {
                        setArteId(valor);
                        setMensaje('');
                      }}
                    />
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-gold"
                  disabled={ocupado}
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
            </div>
          )}

          {!cargando && editor && arte && (
            <EditorLista
              key={editor === 'nueva' ? 'nueva' : editor.id}
              lista={editor === 'nueva' ? null : editor}
              arte={arte}
              orgId={orgId}
              publicarDetalle={textos.publicarDetalle}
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
      <MuestraCinturones grados={lista.grades} />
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
