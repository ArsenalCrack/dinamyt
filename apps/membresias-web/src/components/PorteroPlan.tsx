'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { comprobarPlan, EVENTO_PLAN_VENCIDO, type AvisoPlanVencido } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { diaISO, fmtDiasDesde, fmtFecha } from '@/lib/formato';
import { useI18n, type ClaveTexto } from '@/lib/i18n';
import { BotonSalir } from './BotonSalir';
import { CORREO_SOPORTE } from './PieLegal';

const PORTAL_URL = process.env.NEXT_PUBLIC_ECOSYSTEM_PORTAL_URL || '';

/**
 * Cambia la aplicación por la pantalla de pausa cuando el plan del club no está
 * al día.
 *
 * ── Por qué existe, y por qué no es el aviso rojo de siempre ──
 *
 * Sin esto, un club con el plan vencido veía la API contestar 402 a cada
 * pantalla y la aplicación se llenaba de errores sueltos: «no se pudo cargar la
 * lista», «no se pudo registrar el pago». Cada uno parece un fallo del programa
 * y ninguno dice lo único que hace falta saber, que es que hay que renovar.
 *
 * ── Por qué es primo del mantenimiento y NO el mismo componente ──
 *
 * `PorteroMantenimiento` cierra la aplicación entera, para todo el mundo, y
 * dura minutos. Esto cierra un club, dura hasta que alguien pague, y lo tiene
 * que resolver una persona distinta. Decirle «estamos actualizando» a quien
 * tiene una factura pendiente lo deja esperando a que se arregle solo.
 *
 * ── Por qué NO sondea ──
 *
 * El mantenimiento pregunta cada pocos segundos porque termina solo y el kiosco
 * suele estar sin nadie al lado. Esto no termina solo: termina cuando alguien
 * paga, en otra aplicación y en otro rato. Sondear sería una petición cada seis
 * segundos, indefinidamente, para un club que no está usando el servicio. Lo
 * pregunta el botón, que es cuando hace falta.
 */
export function PorteroPlan({ children }: { children: React.ReactNode }) {
  const [aviso, setAviso] = useState<AvisoPlanVencido | null>(null);

  useEffect(() => {
    const alLlegar = (e: Event) => {
      const detalle = (e as CustomEvent<AvisoPlanVencido>).detail;
      if (detalle) setAviso(detalle);
    };
    window.addEventListener(EVENTO_PLAN_VENCIDO, alLlegar);
    return () => window.removeEventListener(EVENTO_PLAN_VENCIDO, alLlegar);
  }, []);

  return aviso ? <PantallaPausa aviso={aviso} /> : <>{children}</>;
}

/** Lo que el club tiene guardado, que es lo primero que pregunta quien lee esto. */
const GUARDADO: { dato: ClaveTexto; estado: ClaveTexto }[] = [
  { dato: 'ficha.pagos', estado: 'portero.guardados' },
  { dato: 'menu.asistencia', estado: 'portero.guardada' },
  { dato: 'portero.fichas', estado: 'portero.guardadas' },
];

/**
 * La pantalla: el armazón de la portada de DINAMYT (la barra, el titular con su
 * marcador al lado, la franja de cinturones y el pie), con el reloj parado en
 * el día de la pausa.
 *
 * ── Lo que dice, y por qué en ese orden ──
 *
 * Primero que **no se ha perdido nada**. Quien lee esto tiene alumnos delante y
 * su primera pregunta no es cuánto debe: es si se fueron los pagos del mes.
 * Después, qué hacer, que no es lo mismo para todos: el maestro escribe para
 * renovar y a los demás se les dice que eso le toca a él. Mandar a escribir a
 * cada alumno del club llenaría el buzón de gente que no puede pagar el plan.
 */
function PantallaPausa({ aviso }: { aviso: AvisoPlanVencido }) {
  const { t, idioma } = useI18n();
  const { user, club } = useAuth();
  const [prueba, setPrueba] = useState<
    'quieta' | 'comprobando' | 'en-pausa' | 'sin-respuesta'
  >('quieta');

  const nombreClub = aviso.club ?? club?.name ?? null;
  const esMaestro = (aviso.rol ?? user?.role) === 'owner';
  const [antesDelCorreo, trasElCorreo] = t('portero.escribe').split('{correo}');
  const asunto = nombreClub
    ? t('portero.asunto').replace('{club}', nombreClub)
    : t('portero.asuntoSinClub');

  async function comprobar() {
    if (prueba === 'comprobando') return;
    setPrueba('comprobando');
    const respuesta = await comprobarPlan();
    // Se recarga entera y no se quita la pantalla sin más: la sesión se
    // presentó con el club en pausa, así que aquí dentro no hay perfil.
    if (respuesta === 'seguir') window.location.reload();
    else setPrueba(respuesta);
  }

  const marca = (
    <>
      <img src="/logo.png" alt="" width={30} height={30} />
      <span className="marca">
        DINAMYT<span className="marca-app">{t('app.nombre')}</span>
      </span>
    </>
  );

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          {/* La marca lleva al portal, como en el login: Membresías está
              cerrada, pero la cuenta de DINAMYT no. */}
          {PORTAL_URL ? (
            <a href={PORTAL_URL} className="navbar-marca" title={t('login.volverAlPortal')}>
              {marca}
            </a>
          ) : (
            <span className="navbar-marca">{marca}</span>
          )}
          <div className="navbar-derecha">
            <BotonSalir />
          </div>
        </div>
      </header>

      <main className="portero">
        <div className="portero-cuerpo">
          <div className="portero-texto" role="alert">
            <p className="eyebrow">{nombreClub ?? t('portero.plan')}</p>
            <h1 className="display portero-titulo">
              {t('portero.titulo')}{' '}
              <span className="acento">{t('portero.tituloAcento')}</span>
            </h1>
            <p>{t('portero.texto')}</p>
            <p>
              {esMaestro ? (
                <>
                  {antesDelCorreo}
                  <a href={`mailto:${CORREO_SOPORTE}`} className="portero-correo">
                    {CORREO_SOPORTE}
                  </a>
                  {trasElCorreo}
                </>
              ) : (
                t('portero.loRenueva')
              )}
            </p>
          </div>

          <div className="card portero-marcador">
            {aviso.desde && (
              <div className="portero-marcador-cabeza">
                <div>
                  <p className="microetiqueta">{t('portero.desde')}</p>
                  <p className="mono">{fmtFecha(diaISO(new Date(aviso.desde)), idioma)}</p>
                </div>
                <p className="mono portero-reloj">{fmtDiasDesde(aviso.desde, idioma)}</p>
              </div>
            )}
            <dl>
              {GUARDADO.map(({ dato, estado }) => (
                <div key={dato} className="portero-marcador-fila">
                  <dt>{t(dato)}</dt>
                  <dd>
                    <IconoHecho />
                    {t(estado)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="portero-acciones">
            <div className="portero-botones">
              {esMaestro && (
                <a
                  className="btn btn-gold"
                  href={`mailto:${CORREO_SOPORTE}?subject=${encodeURIComponent(asunto)}`}
                >
                  {t('portero.escribir')}
                </a>
              )}
              {/* `aria-disabled` y no `disabled`: desactivado pierde el foco, y
                  con el teclado habría que volver a buscarlo tras cada intento. */}
              <button
                type="button"
                className={`btn ${esMaestro ? 'btn-outline' : 'btn-gold'}`}
                onClick={() => void comprobar()}
                aria-disabled={prueba === 'comprobando'}
              >
                {prueba === 'comprobando'
                  ? t('mant.comprobando')
                  : t(esMaestro ? 'portero.renovamos' : 'portero.comprobar')}
              </button>
            </div>
            {/* La región está siempre, vacía o no: si naciera con el texto, el
                lector de pantalla no lo leería. */}
            <div role="status" className="portero-respuesta">
              {prueba === 'en-pausa' && <p>{t('portero.sigue')}</p>}
              {prueba === 'sin-respuesta' && (
                <p data-tipo="error">{t('portero.sinRespuesta')}</p>
              )}
            </div>
          </div>
        </div>
      </main>

      <div className="cinturon" aria-hidden="true" />
    </>
  );
}

function IconoHecho() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      <path d="m5 12.8 4.4 4.4L19 7.4" />
    </svg>
  );
}
