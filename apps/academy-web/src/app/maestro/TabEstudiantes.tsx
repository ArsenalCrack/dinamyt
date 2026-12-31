'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { SelectorCinturon, SuCinturon } from '@/components/Cinturones';
import { useYo } from '@/components/PorteroAcademy';
import {
  ascenderAPI,
  extraerError,
  getCandidatosAPI,
  getEstudiantesAPI,
  matricularAPI,
  subirCertificadoAPI,
  type Arte,
  type Avance,
  type Candidato,
  type EstudiantePanel,
  type Grado,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';

/** Los cinturones a los que puede ascender: los que vienen después del suyo. */
const siguientes = (arte: Arte, suyo: Grado | null) =>
  arte.grados.filter((g) => !suyo || g.orderIndex > suyo.orderIndex);

/** Pestaña: Estudiantes (RF-ACA-23/25). */
export function TabEstudiantes({ arte }: { arte: Arte }) {
  const { t } = useI18n();
  const { puedeAscender } = useYo();
  const [filas, setFilas] = useState<EstudiantePanel[]>([]);
  const [filtroGrado, setFiltroGrado] = useState('');
  const [asciende, setAsciende] = useState<EstudiantePanel | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  // El certificado oficial es del ascenso, no de la persona.
  const certInputRef = useRef<HTMLInputElement>(null);
  const [certificar, setCertificar] = useState<string | null>(null);
  const [subiendoCert, setSubiendoCert] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setFilas(await getEstudiantesAPI(arte.id, filtroGrado || undefined));
    } catch (err) {
      setError(extraerError(err));
    }
  }, [arte.id, filtroGrado]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  function yaAscendio(alumno: EstudiantePanel, { id, toGradeName }: Avance) {
    setError('');
    setOk(
      t('ascenso.hecho')
        .replace('{nombre}', alumno.fullName ?? alumno.email ?? '')
        .replace('{cinturon}', toGradeName),
    );
    setCertificar(id);
    void cargar();
  }

  function elegirArchivo(avanceId: string) {
    setCertificar(avanceId);
    certInputRef.current?.click();
  }

  function certificarElUltimo({ ultimoAvance }: EstudiantePanel) {
    if (!ultimoAvance) return;
    // Lo que se acaba de decir era de otro ascenso, y su botón también.
    setError('');
    setOk('');
    elegirArchivo(ultimoAvance.id);
  }

  async function subirCertificado(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo || !certificar) return;
    setSubiendoCert(true);
    setError('');
    try {
      await subirCertificadoAPI(certificar, archivo);
      setOk('✅ Certificado oficial subido correctamente.');
      setCertificar(null);
    } catch (err) {
      setError(extraerError(err));
    } finally {
      setSubiendoCert(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <input
        ref={certInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        style={{ display: 'none' }}
        onChange={(e) => void subirCertificado(e)}
      />

      {puedeAscender && <AgregarAlumno arte={arte} hecho={cargar} />}

      <div className="card" style={{ padding: '1.1rem 1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap', marginBottom: '0.7rem' }}>
          <h3 className="eyebrow">Seguimiento grupal</h3>
          <SelectorCinturon
            arte={arte}
            valor={filtroGrado}
            elegir={setFiltroGrado}
            style={{ maxWidth: 220, marginLeft: 'auto' }}
          />
        </div>
        {!puedeAscender && arte.grados.length > 0 && (
          <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '0.7rem' }}>
            {t('ascenso.quien')}
          </p>
        )}
        <div role="status">
          {ok && (
            <p className="msg-ok" style={{ fontSize: '0.85rem', marginBottom: '0.7rem' }}>
              {ok}{' '}
              {certificar && (
                <button
                  className="btn btn-outline btn-sm"
                  disabled={subiendoCert}
                  onClick={() => elegirArchivo(certificar)}
                >
                  📄 {t('ascenso.subirCertificado')}
                </button>
              )}
            </p>
          )}
        </div>
        {error && <p className="msg-error" style={{ fontSize: '0.85rem', marginBottom: '0.7rem' }}>{error}</p>}
        {filas.length === 0 ? (
          <p className="muted" style={{ fontSize: '0.85rem' }}>{t('alumnos.vacio')}</p>
        ) : (
          <div className="tabla-scroll">
            <table>
              <thead>
                <tr>
                  <th>Estudiante</th>
                  <th>{t('academy.cinturon')}</th>
                  <th>Material visto</th>
                  <th>Evaluaciones</th>
                  <th>{t('ascenso.ultimo')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Avatar src={f.avatarUrl} nombre={f.fullName ?? f.email ?? '?'} size={30} />
                        <span>
                          {f.fullName ?? '—'}
                          <span className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>{f.email}</span>
                        </span>
                      </span>
                    </td>
                    <td>
                      <SuCinturon cinturon={f.cinturon} grado={f.grado} />
                      {f.cinturon && !f.grado && arte.grados.length > 0 && (
                        <span className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>
                          {t('cinturon.fuera')}
                        </span>
                      )}
                    </td>
                    <td className="mono">{f.progresoContenido.pct}%</td>
                    <td className="mono">{f.evaluacionesCompletadas}</td>
                    <td className="mono" style={{ fontSize: '0.8rem' }}>
                      {f.ultimoAvance ? new Date(f.ultimoAvance.fecha).toLocaleDateString('es-CO') : '—'}
                    </td>
                    <td>
                      <span style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {puedeAscender && siguientes(arte, f.grado).length > 0 && (
                          <button className="btn btn-gold btn-sm" onClick={() => setAsciende(f)}>
                            ⬆ {t('ascenso.ascender')}
                          </button>
                        )}
                        {f.ultimoAvance && (
                          <button
                            className="btn btn-outline btn-sm"
                            disabled={subiendoCert}
                            onClick={() => certificarElUltimo(f)}
                          >
                            📄 {subiendoCert ? 'Subiendo…' : 'Certificado'}
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {asciende && (
        <Ascenso
          arte={arte}
          alumno={asciende}
          hecho={(avance) => yaAscendio(asciende, avance)}
          cerrar={() => setAsciende(null)}
        />
      )}
    </div>
  );
}

/**
 * Los alumnos del club que no entrenan esta arte. Con una sola la entrenan
 * todos, así que casi siempre no hay ninguno y esto no se ve.
 */
function AgregarAlumno({ arte, hecho }: { arte: Arte; hecho: () => Promise<void> }) {
  const { t } = useI18n();
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [elegido, setElegido] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setCandidatos(await getCandidatosAPI(arte.id));
    } catch (err) {
      setError(extraerError(err));
    }
  }, [arte.id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      await matricularAPI({ martialArtId: arte.id, studentUserId: elegido });
      setElegido('');
      await Promise.all([cargar(), hecho()]);
    } catch (err) {
      setError(extraerError(err));
    } finally {
      setGuardando(false);
    }
  }

  if (candidatos.length === 0 && !error) return null;
  return (
    <form onSubmit={(e) => void agregar(e)} className="card" style={{ padding: '1.1rem 1.25rem' }}>
      <h3 className="eyebrow" style={{ marginBottom: '0.7rem' }}>
        {t('alumnos.agregar').replace('{arte}', arte.name)}
      </h3>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
        <select
          aria-label={t('academy.estudiante')}
          value={elegido}
          onChange={(e) => setElegido(e.target.value)}
          required
          style={{ flex: 1, minWidth: 200 }}
        >
          <option value="" disabled>{t('alumnos.elegir')}</option>
          {candidatos.map((c) => (
            <option key={c.userId} value={c.userId}>
              {[c.fullName ?? c.email, ...c.entrena].join(' · ')}
            </option>
          ))}
        </select>
        <button className="btn btn-gold" type="submit" disabled={guardando}>
          {guardando ? t('comun.guardando') : t('alumnos.agregarBoton')}
        </button>
      </div>
      <p className="muted" style={{ fontSize: '0.8rem', marginTop: '0.5rem' }}>
        {t('alumnos.agregarTexto')}
        {arte.grados.length > 0 && ` ${t('alumnos.agregarCinturon')}`}
      </p>
      {error && <p className="msg-error" style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>{error}</p>}
    </form>
  );
}

/** A qué cinturón asciende, y las notas del examen. Se guarda en el portal. */
function Ascenso({
  arte,
  alumno,
  hecho,
  cerrar,
}: {
  arte: Arte;
  alumno: EstudiantePanel;
  hecho: (avance: Avance) => void;
  cerrar: () => void;
}) {
  const { t } = useI18n();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [toGradeId, setToGradeId] = useState(siguientes(arte, alumno.grado)[0].id);
  const [notes, setNotes] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => dialogo.current?.showModal(), []);

  async function ascender(e: FormEvent) {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      hecho(await ascenderAPI(alumno.id, { toGradeId, notes }));
      dialogo.current?.close();
    } catch (err) {
      setError(extraerError(err));
      setGuardando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="confirmar-caja"
      aria-labelledby="ascenso-titulo"
      onClose={cerrar}
    >
      <form onSubmit={(e) => void ascender(e)}>
        <h2 id="ascenso-titulo" className="confirmar-titulo">
          {t('ascenso.titulo').replace('{nombre}', alumno.fullName ?? alumno.email ?? '')}
        </h2>
        <p className="confirmar-detalle">
          {t('ascenso.ahora')} <SuCinturon cinturon={alumno.cinturon} grado={alumno.grado} />
        </p>
        <label className="confirmar-campo">
          {t('ascenso.nuevo')}
          <select value={toGradeId} onChange={(e) => setToGradeId(e.target.value)}>
            {siguientes(arte, alumno.grado).map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        <label className="confirmar-campo">
          {t('ascenso.notas')}
          <textarea rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <p className="confirmar-detalle">{t('ascenso.queda')}</p>
        {error && <p className="confirmar-error" role="alert">{error}</p>}
        <div className="confirmar-botones">
          <button type="button" className="btn btn-outline" onClick={() => dialogo.current?.close()}>
            {t('comun.cancelar')}
          </button>
          <button type="submit" className="btn btn-gold" disabled={guardando}>
            {guardando ? t('comun.guardando') : t('ascenso.ascender')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
