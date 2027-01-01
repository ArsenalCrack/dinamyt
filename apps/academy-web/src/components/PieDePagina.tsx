'use client';

/* eslint-disable @next/next/no-img-element */
import { ControlesApariencia } from '@/components/ControlesApariencia';
import { Version } from '@/components/Version';
import { PORTAL_URL } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const CORREO_SOPORTE =
  process.env.NEXT_PUBLIC_SUPPORT_CONTACT_EMAIL || 'soporte@dinamyt.org';

/**
 * El año es el de la versión, no el del reloj. Con el reloj, una página
 * compilada en diciembre y abierta en enero no coincide con lo que calcula el
 * navegador, y React la rehace entera: se pierde el tema claro.
 */
const PRIMER_AÑO = 2026;
const AÑO = Number(process.env.NEXT_PUBLIC_VERSION_FECHA?.slice(0, 4));
const AÑOS = AÑO > PRIMER_AÑO ? `${PRIMER_AÑO}–${AÑO}` : PRIMER_AÑO;

const EN_OTRA_PESTAÑA = { target: '_blank', rel: 'noopener noreferrer' };

/** El mismo pie que las otras webs: `.pie`, en los estilos compartidos. */
export function PieDePagina() {
  const { t } = useI18n();
  return (
    <footer className="pie">
      <div className="pie-fila">
        <span className="pie-marca" translate="no">
          <img src="/logo.png" alt="" width={22} height={22} />
          {t('app.nombre')}
        </span>
        <nav className="pie-enlaces">
          <a href={PORTAL_URL} {...EN_OTRA_PESTAÑA}>
            {t('pie.cuenta')}
          </a>
          <a href={`${PORTAL_URL}/privacidad`} {...EN_OTRA_PESTAÑA}>
            {t('pie.privacidad')}
          </a>
          <a href={`mailto:${CORREO_SOPORTE}`} className="pie-soporte">
            <span aria-hidden="true">✉</span>
            <span>{t('pie.ayuda')}</span>
            <span className="pie-correo">{CORREO_SOPORTE}</span>
          </a>
        </nav>
      </div>

      <ControlesApariencia />

      <div className="pie-legal">
        <p>
          © {AÑOS} <strong>Amir Sarmiento</strong> · {t('pie.derechos')}
        </p>
        <p className="pie-legal-nota">{t('pie.obra')}</p>
        <p className="pie-legal-nota">
          <a href={`${PORTAL_URL}/privacidad#ia`} {...EN_OTRA_PESTAÑA}>
            {t('pie.ia')}
          </a>
        </p>
        <Version />
      </div>
    </footer>
  );
}
