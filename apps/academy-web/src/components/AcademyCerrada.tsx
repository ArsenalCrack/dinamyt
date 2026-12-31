'use client';

/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import {
  leerPase,
  obtenerToken,
  PORTAL_URL,
  refrescarSesionAPI,
  type AvisoCerrada,
} from '@/lib/api';
import { clubAbierto, olvidarClub } from '@/lib/club';
import { useI18n } from '@/lib/i18n';
import { getSesion } from '@/lib/session';
import { BotonSalir } from './BotonSalir';

/** ¿Le queda otro club en el que probar? */
function tieneOtroClub(): boolean {
  const este = clubAbierto();
  const suyos = leerPase(obtenerToken() ?? '')?.academy_clubs ?? [];
  return este !== null && suyos.some((c) => c.id !== este);
}

/**
 * Academy no se abre, y por qué. Va en el sitio de la aplicación entera: sin
 * esto, cada pantalla se llenaba de errores sueltos que parecían fallos.
 *
 * Es la misma casa que la pausa de Membresías (`PorteroPlan`): barra, titular,
 * marcador al lado y la franja abajo.
 */
export function AcademyCerrada({ motivo, club }: AvisoCerrada) {
  const { t } = useI18n();
  const [comprobando, setComprobando] = useState(false);
  const sesion = getSesion();
  const otro = motivo !== 'SIN_RESPUESTA' && tieneOtroClub();
  const conEntregas = motivo !== 'SIN_CLUB' && motivo !== 'SIN_CLUBES';

  async function comprobar() {
    setComprobando(true);
    // Este ya no se abre: sin pedir ninguno, la API abre el primero que pueda.
    if (motivo === 'CLUB_AJENO' || motivo === 'SUSPENDIDO') olvidarClub();
    // El pase viejo dice lo de antes: qué clubes la abren viene escrito en él.
    await refrescarSesionAPI();
    window.location.reload();
  }

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <a href={PORTAL_URL} className="navbar-marca" title={t('menu.ecosistema')}>
            <img src="/logo.png" alt="" width={30} height={30} />
            <span className="marca">
              DINAMYT<span className="marca-app">Academy</span>
            </span>
          </a>
          <div className="navbar-derecha">
            <BotonSalir className="btn btn-danger btn-sm" />
          </div>
        </div>
      </header>

      <main className="portero">
        <div className="portero-cuerpo">
          <div className="portero-texto" role="alert">
            <p className="eyebrow">{club ?? t('app.nombre')}</p>
            <h1 className="display portero-titulo">
              {t(`cerrada.${motivo}.titulo`)}{' '}
              <span className="acento">{t(`cerrada.${motivo}.acento`)}</span>
            </h1>
            <p>{t(`cerrada.${motivo}.texto`)}</p>
            <p>{t(`cerrada.${motivo}.salida`)}</p>
          </div>

          <dl className="card portero-marcador">
            <div className="portero-marcador-fila">
              <dt>{t('cerrada.entraste')}</dt>
              <dd>{sesion?.fullName || sesion?.email}</dd>
            </div>
            {sesion?.fullName && (
              <div className="portero-marcador-fila">
                <dt>{t('login.correo')}</dt>
                <dd>{sesion.email}</dd>
              </div>
            )}
            {conEntregas && (
              <div className="portero-marcador-fila">
                <dt>{t('cerrada.entregas')}</dt>
                <dd className="msg-ok">{t('cerrada.guardadas')}</dd>
              </div>
            )}
          </dl>

          <div className="portero-botones">
            {/* `aria-disabled` y no `disabled`: desactivado pierde el foco. */}
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => {
                if (!comprobando) void comprobar();
              }}
              aria-disabled={comprobando}
            >
              {comprobando
                ? t('cerrada.comprobando')
                : t(otro ? 'cerrada.otroClub' : 'cerrada.comprobar')}
            </button>
            <a href={`${PORTAL_URL}/dashboard`} className="btn btn-outline">
              {t('menu.ecosistema')}
            </a>
          </div>
        </div>
      </main>

      <div className="cinturon" aria-hidden="true" />
    </>
  );
}
