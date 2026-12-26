'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import axios from 'axios';
import {
  cargarCatalogoGestion, copiarListaGrados, crearListaGrados, guardarListaGrados, usarListaGrados,
  type ArteCatalogo, type CambiosListaGrados, type CatalogoGradosDatos,
  type FamiliaGrado, type GradoCatalogo, type GrupoCompetencia, type ListaGrados, type PatronCinturon,
} from '@/lib/catalogo';
import { extraerError } from '@/lib/api';
import { useI18n, type ClaveTexto } from '@/lib/i18n';
import { Campo } from '@/components/Campo';
import { Cargando } from '@/components/Cargando';
import { useConfirmar } from '@/components/Confirmar';
import { MensajeVivo } from '@/components/MensajeVivo';
import { SelectMenu } from '@/components/SelectMenu';
import styles from './CatalogoGrados.module.css';

const FAMILIAS: Record<FamiliaGrado, ClaveTexto> = {
  local: 'catalog.familiaLocal', kup: 'catalog.familiaKup', kyu: 'catalog.familiaKyu',
  gup: 'catalog.familiaGup', poom: 'catalog.familiaPoom', dan: 'catalog.familiaDan',
};
const PATRONES: Record<PatronCinturon, ClaveTexto> = {
  solid: 'catalog.patronSolid', stripe: 'catalog.patronStripe', tip: 'catalog.patronTip',
  bicolor: 'catalog.patronBicolor', bands: 'catalog.patronBands',
};
const GRUPOS: Record<GrupoCompetencia, ClaveTexto> = {
  BLANCO: 'catalog.grupoBlanco', PRINCIPIANTE: 'catalog.grupoPrincipiante',
  INTERMEDIO: 'catalog.grupoIntermedio', AVANZADO: 'catalog.grupoAvanzado', NEGRO: 'catalog.grupoNegro',
};
const COLORES: Record<string, string> = {
  white: '#ffffff', yellow: '#ffff00', orange: '#ffa500', green: '#008000', blue: '#0000ff',
  red: '#ff0000', brown: '#a52a2a', black: '#000000', gray: '#808080', grey: '#808080',
  purple: '#800080', pink: '#ffc0cb', cyan: '#00ffff', gold: '#ffd700', violet: '#ee82ee',
  navy: '#000080', teal: '#008080', maroon: '#800000', silver: '#c0c0c0', lime: '#00ff00',
};
function colorHex(color: string): string {
  const valor = COLORES[color.toLowerCase()] ?? color;
  return /^#[\da-f]{3}$/i.test(valor) ? `#${[...valor.slice(1)].map((c) => c + c).join('')}` : valor;
}
function colorValido(color: string): boolean { return /^#[\da-f]{6}$/i.test(colorHex(color)); }
function enlaceSeguro(url: string | null): string | undefined {
  if (!url) return undefined;
  try { const parsed = new URL(url); return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : undefined; }
  catch { return undefined; }
}

function Cinturon({ grado }: { grado: Pick<GradoCatalogo, 'color' | 'secondaryColor' | 'pattern'> }) {
  return <span aria-hidden="true" className={styles.cinturon} data-patron={grado.pattern}
    style={{ '--cinturon-color': colorValido(grado.color) ? grado.color : 'transparent',
      '--cinturon-secundario': grado.secondaryColor && colorValido(grado.secondaryColor) ? grado.secondaryColor : 'transparent' } as CSSProperties} />;
}

/** El catálogo se abre a petición: el padrón y los cobros siguen siendo el centro del panel. */
export function CatalogoGrados({ orgId }: { orgId?: string }) {
  const { t } = useI18n();
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<CatalogoGradosDatos | null>(null);
  const [arteId, setArteId] = useState('');
  const [cargando, setCargando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [editor, setEditor] = useState<ListaGrados | 'nueva' | null>(null);
  const { confirmar, dialogo } = useConfirmar();
  const seccionRef = useRef<HTMLElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  const habiaEditor = useRef(false);
  const errorCargaRef = useRef(t('catalog.errorCarga'));
  errorCargaRef.current = t('catalog.errorCarga');
  const copiandoRef = useRef(false);

  const cargar = useCallback(async (conEspera = true) => {
    setCargando(conEspera); setError('');
    try {
      const resultado = await cargarCatalogoGestion(orgId);
      setDatos(resultado);
      setArteId((actual) => resultado.arts.some((a) => a.id === actual) ? actual : resultado.arts[0]?.id ?? '');
    } catch (e) { setError(extraerError(e, errorCargaRef.current)); }
    finally { setCargando(false); }
  }, [orgId]);

  useEffect(() => { if (abierto) void cargar(); }, [abierto, cargar]);
  // El editor mide varias pantallas: al abrirlo o cerrarlo se vuelve al principio
  // de la sección. Si no, al guardar la página se encoge y uno acaba en el pie.
  useEffect(() => {
    if (!editor && !habiaEditor.current) return;
    habiaEditor.current = Boolean(editor);
    seccionRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    if (!editor) tituloRef.current?.focus({ preventScroll: true });
  }, [editor]);
  useEffect(() => {
    if (mensaje || error) avisoRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [mensaje, error]);

  function incorporar(lista: ListaGrados) {
    setDatos((actual) => actual ? { ...actual, lists: [...actual.lists.filter((l) => l.id !== lista.id), lista] } : actual);
  }

  async function copiar(lista: ListaGrados) {
    if (copiandoRef.current) return;
    copiandoRef.current = true;
    if (!await confirmar({ titulo: t('catalog.copiar'), detalle: t('catalog.sinCambios'), textoOk: t('catalog.copiar'), textoCancelar: t('comun.cancelar') })) { copiandoRef.current = false; return; }
    setOcupado(true); setError(''); setMensaje('');
    try {
      const copia = await copiarListaGrados(lista.id, orgId ?? null, `${t('catalog.copia')} ${lista.name}`.slice(0, 200));
      incorporar(copia); setEditor(copia); setMensaje(t('catalog.copiaCreada'));
    } catch (e) { setError(extraerError(e, t('catalog.errorCopiar'))); }
    finally { copiandoRef.current = false; setOcupado(false); }
  }

  async function usar(lista: ListaGrados) {
    if (!orgId || !await confirmar({ titulo: t('catalog.usarTitulo'), detalle: t('catalog.usarDetalle'), textoOk: t('catalog.usar'), textoCancelar: t('comun.cancelar') })) return;
    setOcupado(true); setError(''); setMensaje('');
    try {
      const seleccion = await usarListaGrados(orgId, lista);
      setDatos((actual) => actual ? { ...actual, selections: [...(actual.selections ?? []).filter((s) => s.artId !== seleccion.artId), seleccion] } : actual);
      setMensaje(t('catalog.usada'));
      // El botón que se pulsó ya no está: esta lista pasó a ser la que está en uso.
      tituloRef.current?.focus({ preventScroll: true });
    } catch (e) { setError(extraerError(e, t('catalog.errorUsar'))); }
    finally { setOcupado(false); }
  }

  const arte = datos?.arts.find((a) => a.id === arteId);
  const enUsoId = datos?.selections?.find((s) => s.artId === arteId)?.resolvedListId;
  const listas = datos?.lists.filter((l) => l.artId === arteId).sort((a, b) => a.name.localeCompare(b.name)) ?? [];

  return <section ref={seccionRef} className={`card p-5 ${styles.catalogo}`} aria-labelledby={`${id}-titulo`}>
    <header className={styles.cabecera}>
      <div><h2 id={`${id}-titulo`} ref={tituloRef} tabIndex={-1}>{t('catalog.titulo')}</h2>
        <p className={styles.descripcion}>{t(orgId ? 'catalog.descripcionOrg' : 'catalog.descripcionAdmin')}</p></div>
      {!editor && <button type="button" className="btn btn-outline" aria-expanded={abierto}
        aria-controls={`${id}-contenido`} onClick={() => setAbierto(!abierto)}>{t(abierto ? 'catalog.ocultar' : 'catalog.abrir')}</button>}
    </header>
    {abierto && <div id={`${id}-contenido`} className={styles.contenido}>
      <div ref={avisoRef}>
        <MensajeVivo tono="error" texto={error} className="mb-4 text-sm" />
        <MensajeVivo tono="ok" texto={mensaje} className="mb-4 text-sm" />
        {error && !editor && <button type="button" className="btn btn-outline mb-4" disabled={cargando || ocupado} onClick={() => void cargar()}>{t('comun.reintentar')}</button>}
      </div>
      {cargando ? <Cargando encajado mensaje={t('catalog.cargando')} /> : datos && <>
        {!editor && <>
          <div className={styles.barra}>
            <div className={styles.filtro}><label htmlFor={`${id}-arte`}>{t('catalog.arte')}</label>
              <SelectMenu id={`${id}-arte`} name="catalogoArte" valor={arteId} disabled={ocupado} etiquetaAria={t('catalog.arte')}
                opciones={datos.arts.map((a) => ({ valor: a.id, etiqueta: a.name }))} onChange={(valor) => { setArteId(valor); setMensaje(''); }} />
            </div>
            <button type="button" className="btn btn-gold" disabled={ocupado || !arte} onClick={() => { setEditor('nueva'); setError(''); setMensaje(''); }}>{t('catalog.nueva')}</button>
          </div>
          {listas.length === 0 && <p className={styles.vacio}>{t('catalog.sinListas')}</p>}
          <ul className={styles.listas}>{listas.map((lista) => {
            const propia = lista.ownerOrgId === (orgId ?? null);
            const url = enlaceSeguro(lista.sourceUrl);
            return <li key={lista.id} className={styles.lista}>
              <div className={styles.acciones}>
                <span className="badge">{t(lista.ownerOrgId === null ? 'catalog.plantilla' : propia ? 'catalog.propia' : 'catalog.organizacion')}</span>
                <span className={`badge ${lista.isPublished ? 'badge-ok' : ''}`}>{t(lista.isPublished ? 'catalog.publicada' : 'catalog.borrador')}</span>
                {lista.id === enUsoId && <span className="badge badge-gold">{t('catalog.enUso')}</span>}
              </div>
              <h3>{lista.name}</h3>
              <p className={styles.fuente}>{lista.sourceLabel || t('catalog.sinFuente')}{lista.sourceEdition && ` · ${lista.sourceEdition}`}
                {lista.sourceScope && ` · ${lista.sourceScope}`}{url && <> · <a href={url} target="_blank" rel="noreferrer">{t('catalog.verFuente')}</a></>}</p>
              {lista.sourceNotes && <details className={styles.notas}><summary>{t('catalog.notas')}</summary><p>{lista.sourceNotes}</p></details>}
              <ul className={styles.muestra}>{lista.grades.slice(0, 6).map((grado) => <li key={grado.id}><Cinturon grado={grado} />{grado.name}</li>)}</ul>
              <p className="mb-3 text-xs text-muted">{lista.grades.length} {t(lista.grades.length === 1 ? 'catalog.grado' : 'catalog.grados')}</p>
              <div className={styles.acciones}>
                {propia && <button type="button" className="btn btn-outline" disabled={ocupado} onClick={() => { setEditor(lista); setError(''); setMensaje(''); }}>{t('catalog.editar')}</button>}
                {orgId && lista.isPublished && lista.id !== enUsoId && <button type="button" className="btn btn-outline" disabled={ocupado} onClick={() => void usar(lista)}>{t('catalog.usar')}</button>}
                <button type="button" className="btn btn-outline" disabled={ocupado} onClick={() => void copiar(lista)}>{t('catalog.copiar')}</button>
              </div>
            </li>;
          })}</ul>
        </>}
        {editor && arte && <EditorLista key={typeof editor === 'string' ? 'nueva' : editor.id}
          lista={editor === 'nueva' ? null : editor} arte={arte} ownerOrgId={orgId ?? null}
          onCerrar={() => setEditor(null)} onGuardado={(lista) => {
            const yaPublicada = editor !== 'nueva' && editor.isPublished;
            incorporar(lista); setEditor(null); setMensaje(t(lista.isPublished && !yaPublicada ? 'catalog.publicado' : 'catalog.guardado'));
            // Publicar en una federación también elige esa lista: se relee cuál quedó en uso.
            if (orgId) void cargar(false);
          }}
          onRecargar={() => { setEditor(null); void cargar(); }} />}
      </>}
    </div>}
    {dialogo}
  </section>;
}

type GradoBorrador = Omit<CambiosListaGrados['grades'][number], 'number'> & { clave: string; numero: string };
type CamposLista = Pick<CambiosListaGrados, 'name' | 'sourceLabel' | 'sourceUrl' | 'sourceEdition' | 'sourceScope' | 'sourceNotes'>;
function EditorLista({ lista, arte, ownerOrgId, onCerrar, onGuardado, onRecargar }: {
  lista: ListaGrados | null; arte: ArteCatalogo; ownerOrgId: string | null;
  onCerrar: () => void; onGuardado: (lista: ListaGrados) => void; onRecargar: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const nombreRef = useRef<HTMLInputElement>(null);
  const [campos, setCampos] = useState<CamposLista>({ name: lista?.name ?? '', sourceLabel: lista?.sourceLabel ?? '', sourceUrl: lista?.sourceUrl ?? '', sourceEdition: lista?.sourceEdition ?? '', sourceScope: lista?.sourceScope ?? '', sourceNotes: lista?.sourceNotes ?? '' });
  const [grados, setGrados] = useState<GradoBorrador[]>(() => (lista?.grades ?? []).filter((g) => g.isActive !== false).sort((a, b) => a.sortOrder - b.sortOrder).map((g) => ({ ...g, clave: g.id, numero: g.number === null ? '' : String(g.number) })));
  const inicial = useRef(JSON.stringify({ campos, grados }));
  const [gradoAbierto, setGradoAbierto] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [conflicto, setConflicto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const { confirmar, dialogo } = useConfirmar();
  const sucio = inicial.current !== JSON.stringify({ campos, grados });

  useEffect(() => { nombreRef.current?.focus(); }, []);
  useEffect(() => {
    if (!sucio) return;
    const proteger = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', proteger);
    return () => window.removeEventListener('beforeunload', proteger);
  }, [sucio]);

  function campo(nombre: keyof CamposLista, valor: string) {
    setCampos((antes) => ({ ...antes, [nombre]: valor }));
    setErrores((antes) => ({ ...antes, [nombre]: '' }));
  }
  function cambiarGrado(clave: string, cambios: Partial<GradoBorrador>) {
    setGrados((antes) => antes.map((g) => g.clave === clave ? { ...g, ...cambios } : g));
    setErrores((antes) => Object.fromEntries(Object.entries(antes).filter(([k]) => !k.startsWith(`${clave}.`))));
  }
  async function cerrar(recargar = false) {
    if (sucio && !await confirmar({ titulo: t('catalog.descartarTitulo'), detalle: t('catalog.descartarDetalle'), textoOk: t('catalog.descartar'), textoCancelar: t('comun.cancelar'), tono: 'peligro' })) return;
    (recargar ? onRecargar : onCerrar)();
  }
  function agregar() {
    if (grados.length >= 100) { setError(t('catalog.errorMaxGrados')); return; }
    const clave = crypto.randomUUID();
    setGrados((antes) => [...antes, { clave, name: '', family: 'local', numero: '', color: '#ffffff', secondaryColor: null, pattern: 'solid', competitionGroup: null, sortOrder: antes.length }]);
    setGradoAbierto(clave);
    requestAnimationFrame(() => document.getElementById(`${id}-${clave}-name`)?.focus());
  }
  function mover(indice: number, salto: number) {
    setGrados((antes) => { const copia = [...antes]; const destino = indice + salto; if (destino >= 0 && destino < copia.length) [copia[indice], copia[destino]] = [copia[destino], copia[indice]]; return copia; });
  }
  async function retirar(grado: GradoBorrador) {
    if (!await confirmar({ titulo: t('catalog.retirarTitulo'), detalle: <>{grado.name && <p className="mb-2 font-semibold">{grado.name}</p>}{t('catalog.retirarDetalle')}</>, textoOk: t('catalog.retirar'), textoCancelar: t('comun.cancelar'), tono: 'peligro' })) return;
    setGrados((antes) => antes.filter((g) => g.clave !== grado.clave));
    if (gradoAbierto === grado.clave) setGradoAbierto(null);
  }

  async function guardar(publicar: boolean) {
    if (guardandoRef.current) return;
    const fallos: Record<string, string> = {};
    const nombres = new Map<string, string>();
    if (!campos.name.trim()) fallos.name = t('catalog.errorNombre');
    else if (campos.name.trim().length > 200) fallos.name = t('catalog.errorTituloLargo');
    if (campos.sourceUrl?.trim() && !enlaceSeguro(campos.sourceUrl.trim())) fallos.sourceUrl = t('catalog.errorUrl');
    for (const g of grados) {
      if (!g.name.trim()) fallos[`${g.clave}.name`] = t('catalog.errorGradoNombre');
      else if (g.name.trim().length > 50) fallos[`${g.clave}.name`] = t('catalog.errorGradoLargo');
      else {
        const nombre = g.name.trim().replace(/\s+/g, ' ').toLowerCase();
        if (nombres.has(nombre)) fallos[`${g.clave}.name`] = t('catalog.errorGradoDuplicado');
        nombres.set(nombre, g.clave);
      }
      if (g.numero && (!/^\d+$/.test(g.numero) || Number(g.numero) < 1 || Number(g.numero) > 100)) fallos[`${g.clave}.numero`] = t('catalog.errorNumero');
      if (!colorValido(g.color)) fallos[`${g.clave}.color`] = t('catalog.errorColor');
      if (g.pattern !== 'solid' && (!g.secondaryColor || !colorValido(g.secondaryColor))) fallos[`${g.clave}.secondaryColor`] = t('catalog.errorColor');
    }
    setErrores(fallos); setError(''); setConflicto(false);
    if (Object.keys(fallos).length) {
      const primero = Object.keys(fallos)[0];
      if (primero.includes('.')) setGradoAbierto(primero.split('.')[0]);
      setError(t('catalog.revisarCampos'));
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (publicar && !grados.length) { setError(t('catalog.errorGrados')); formRef.current?.querySelector<HTMLButtonElement>('[data-agregar]')?.focus(); return; }
    guardandoRef.current = true;
    if (publicar && !await confirmar({ titulo: t(lista?.isPublished ? 'catalog.actualizarPublicada' : 'catalog.publicarTitulo'), detalle: t(ownerOrgId && !lista?.isPublished ? 'catalog.publicarDetalleOrg' : 'catalog.publicarDetalle'), textoOk: t(lista?.isPublished ? 'catalog.guardar' : 'catalog.publicar'), textoCancelar: t('comun.cancelar') })) { guardandoRef.current = false; return; }
    setGuardando(true);
    const texto = (valor: string | null) => valor?.trim() || null;
    const cambios: CambiosListaGrados = {
      ...campos, name: campos.name.trim(), sourceLabel: texto(campos.sourceLabel), sourceUrl: texto(campos.sourceUrl),
      sourceEdition: texto(campos.sourceEdition), sourceScope: texto(campos.sourceScope), sourceNotes: texto(campos.sourceNotes),
      isPublished: publicar,
      grades: grados.map((g, indice) => ({ ...(g.id ? { id: g.id } : {}), sortOrder: indice, name: g.name.trim(), family: g.family,
        number: g.numero ? Number(g.numero) : null, color: g.color, secondaryColor: g.pattern === 'solid' ? null : g.secondaryColor,
        pattern: g.pattern, competitionGroup: arte.slug === 'hapkido' ? g.competitionGroup : null })),
    };
    try {
      onGuardado(lista ? await guardarListaGrados(lista.id, lista.revision, cambios)
        : await crearListaGrados({ ...cambios, artId: arte.id, ownerOrgId }));
    }
    catch (e) { const choque = axios.isAxiosError(e) && e.response?.status === 409; setConflicto(choque); setError(extraerError(e, t(choque ? 'catalog.conflicto' : 'catalog.errorGuardar'))); }
    finally { guardandoRef.current = false; setGuardando(false); }
  }
  function enviar(e: FormEvent) { e.preventDefault(); void guardar(lista?.isPublished ?? false); }

  const metadatos: { clave: keyof CamposLista; etiqueta: ClaveTexto; max: number; tipo?: string }[] = [
    { clave: 'name', etiqueta: 'catalog.nombre', max: 200 }, { clave: 'sourceLabel', etiqueta: 'catalog.fuente', max: 200 },
    { clave: 'sourceUrl', etiqueta: 'catalog.fuenteUrl', max: 2048, tipo: 'url' }, { clave: 'sourceEdition', etiqueta: 'catalog.fuenteEdicion', max: 100 },
    { clave: 'sourceScope', etiqueta: 'catalog.alcance', max: 200 },
  ];
  return <form ref={formRef} className={styles.editor} onSubmit={enviar} noValidate>
    <fieldset disabled={guardando}>
      <div className={styles.cabecera}><div><p className="eyebrow mb-1">{arte.name}</p><h3>{t(lista ? 'catalog.edicion' : 'catalog.creacion')}</h3></div>
        <button type="button" className="btn btn-outline" onClick={() => void cerrar()}>{t('comun.cancelar')}</button></div>
      <div className={styles.campos}>{metadatos.map(({ clave, etiqueta, max, tipo }) => <Campo key={clave} htmlFor={`${id}-${clave}`} etiqueta={t(etiqueta)} pista={clave !== 'name' ? t('catalog.opcional') : undefined} error={errores[clave]}>
        <input id={`${id}-${clave}`} name={clave} ref={clave === 'name' ? nombreRef : undefined} type={tipo ?? 'text'} autoComplete="off" maxLength={max}
          value={campos[clave] ?? ''} onChange={(e) => campo(clave, e.target.value)} aria-invalid={Boolean(errores[clave])} />
      </Campo>)}
        <div className={styles.completo}><Campo etiqueta={t('catalog.notas')} htmlFor={`${id}-notas`} pista={t('catalog.opcional')}>
          <textarea id={`${id}-notas`} name="sourceNotes" maxLength={4000} autoComplete="off" value={campos.sourceNotes ?? ''} onChange={(e) => campo('sourceNotes', e.target.value)} />
        </Campo></div>
      </div>
      <div className={`${styles.cabecera} mt-6`}><div><h4 className="font-semibold">{t('catalog.orden')}</h4><p className={styles.descripcion}>{t('catalog.ordenPista')}</p></div>
        <button type="button" data-agregar className="btn btn-outline" onClick={agregar}>{t('catalog.agregar')}</button></div>
      {!grados.length && <p className={styles.vacio}>{t('catalog.sinGrados')}</p>}
      <ol className={styles.grados}>{grados.map((g, indice) => {
        const abierto = gradoAbierto === g.clave;
        const gid = `${id}-${g.clave}`;
        return <li key={g.clave} className={styles.grado}>
          <div className={styles.fila}><span className={styles.numero} aria-hidden="true">{indice + 1}</span><Cinturon grado={g} />
            <strong className={styles.nombreGrado}>{g.name || t('catalog.gradoNuevo')}</strong>
            <div className={styles.ordenar}>
              <button type="button" className="btn btn-outline" disabled={indice === 0} aria-label={`${t('catalog.subir')}: ${g.name || t('catalog.gradoNuevo')}`} onClick={() => mover(indice, -1)}>↑</button>
              <button type="button" className="btn btn-outline" disabled={indice === grados.length - 1} aria-label={`${t('catalog.bajar')}: ${g.name || t('catalog.gradoNuevo')}`} onClick={() => mover(indice, 1)}>↓</button>
            </div>
            <button type="button" className={`btn btn-outline ${styles.editarGrado}`} aria-expanded={abierto} aria-controls={`${gid}-detalle`}
              aria-label={`${t(abierto ? 'catalog.cerrarGrado' : 'catalog.editarGrado')}: ${g.name || t('catalog.gradoNuevo')}`} onClick={() => setGradoAbierto(abierto ? null : g.clave)}>{t(abierto ? 'catalog.cerrarGrado' : 'catalog.editarGrado')}</button>
          </div>
          {abierto && <div id={`${gid}-detalle`} className={styles.detalleGrado}><div className={styles.campos}>
            <Campo htmlFor={`${gid}-name`} etiqueta={t('catalog.gradoNombre')} error={errores[`${g.clave}.name`]}>
              <input id={`${gid}-name`} name={`grado-${g.clave}-nombre`} maxLength={50} autoComplete="off" value={g.name} aria-invalid={Boolean(errores[`${g.clave}.name`])} onChange={(e) => cambiarGrado(g.clave, { name: e.target.value })} />
            </Campo>
            <Campo htmlFor={`${gid}-family`} etiqueta={t('catalog.familia')}>
              <SelectMenu id={`${gid}-family`} name={`grado-${g.clave}-familia`} valor={g.family} disabled={guardando} etiquetaAria={t('catalog.familia')}
                onChange={(valor) => cambiarGrado(g.clave, { family: valor as FamiliaGrado })} opciones={Object.entries(FAMILIAS).map(([valor, clave]) => ({ valor, etiqueta: t(clave) }))} />
            </Campo>
            <Campo htmlFor={`${gid}-numero`} etiqueta={t('catalog.numero')} pista={t('catalog.opcional')} error={errores[`${g.clave}.numero`]}>
              <input id={`${gid}-numero`} name={`grado-${g.clave}-numero`} type="number" min={1} max={100} step={1} autoComplete="off" value={g.numero} aria-invalid={Boolean(errores[`${g.clave}.numero`])} onChange={(e) => cambiarGrado(g.clave, { numero: e.target.value })} />
            </Campo>
            <Campo htmlFor={`${gid}-pattern`} etiqueta={t('catalog.patron')}>
              <SelectMenu id={`${gid}-pattern`} name={`grado-${g.clave}-patron`} valor={g.pattern} disabled={guardando} etiquetaAria={t('catalog.patron')}
                onChange={(valor) => cambiarGrado(g.clave, { pattern: valor as PatronCinturon, secondaryColor: valor === 'solid' ? null : g.secondaryColor ?? '#000000' })} opciones={Object.entries(PATRONES).map(([valor, clave]) => ({ valor, etiqueta: t(clave) }))} />
            </Campo>
            <Campo htmlFor={`${gid}-color`} etiqueta={t('catalog.color')} error={errores[`${g.clave}.color`]}><div className={styles.color}>
              <input id={`${gid}-color`} name={`grado-${g.clave}-color`} type="color" value={colorValido(g.color) ? colorHex(g.color) : '#ffffff'} aria-invalid={Boolean(errores[`${g.clave}.color`])} onChange={(e) => cambiarGrado(g.clave, { color: e.target.value })} /><Cinturon grado={g} />
            </div></Campo>
            {g.pattern !== 'solid' && <Campo htmlFor={`${gid}-secondaryColor`} etiqueta={t('catalog.segundoColor')} error={errores[`${g.clave}.secondaryColor`]}><div className={styles.color}>
              <input id={`${gid}-secondaryColor`} name={`grado-${g.clave}-segundo-color`} type="color" value={g.secondaryColor && colorValido(g.secondaryColor) ? colorHex(g.secondaryColor) : '#000000'} aria-invalid={Boolean(errores[`${g.clave}.secondaryColor`])} onChange={(e) => cambiarGrado(g.clave, { secondaryColor: e.target.value })} />
            </div></Campo>}
            {arte.slug === 'hapkido' && <Campo htmlFor={`${gid}-grupo`} etiqueta={t('catalog.grupo')}>
              <SelectMenu id={`${gid}-grupo`} name={`grado-${g.clave}-grupo`} valor={g.competitionGroup ?? ''} disabled={guardando} etiquetaAria={t('catalog.grupo')}
                onChange={(valor) => cambiarGrado(g.clave, { competitionGroup: (valor || null) as GrupoCompetencia | null })} opciones={[{ valor: '', etiqueta: t('catalog.sinGrupo') }, ...Object.entries(GRUPOS).map(([valor, clave]) => ({ valor, etiqueta: t(clave) }))]} />
            </Campo>}
          </div><div className="mt-4"><button type="button" className="btn btn-danger" onClick={() => void retirar(g)}>{t('catalog.retirar')}</button></div></div>}
        </li>;
      })}</ol>
      {arte.slug !== 'hapkido' && <p className={styles.descripcion}>{t('catalog.competenciaPendiente')}</p>}
      <div className={styles.pie}><div className={styles.acciones}>
        <button type="submit" className="btn btn-gold">{t(guardando ? 'catalog.guardando' : lista?.isPublished ? 'catalog.guardar' : 'catalog.guardarBorrador')}</button>
        <button type="button" className="btn btn-outline" onClick={() => void guardar(!lista?.isPublished)}>{t(lista?.isPublished ? 'catalog.despublicar' : 'catalog.publicar')}</button>
        <button type="button" className="btn btn-outline" onClick={() => void cerrar()}>{t('comun.cancelar')}</button>
      </div>
        <MensajeVivo tono="error" texto={error} className="mt-3 text-sm" />
        {conflicto && <><p className={styles.descripcion}>{t('catalog.conflicto')}</p><button type="button" className="btn btn-outline mt-3" onClick={() => void cerrar(true)}>{t('catalog.recargar')}</button></>}
      </div>
    </fieldset>
    {dialogo}
  </form>;
}
