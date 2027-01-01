'use client';

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { ControlesApariencia } from '@/components/ControlesApariencia';
import { Icono } from '@/components/Icono';
import { Version } from '@/components/Version';
import { CORREO_SOPORTE } from '@/lib/contacto';
import { useI18n } from '@/lib/i18n';

const CAMPEONATOS_URL =
  process.env.NEXT_PUBLIC_CAMPEONATOS_URL || 'http://localhost:3003';

/**
 * El aviso de derechos, que hasta ahora solo llevaba Membresías.
 *
 * Los dos pies eran distintos en dos aplicaciones que son la misma cuenta: el
 * de aquí tenía marca, enlaces y soporte pero ningún aviso de derechos; el del
 * club tenía el aviso y nada más. Ahora los dos dicen lo mismo en el mismo
 * orden —arriba quién es y dónde pedir ayuda, abajo de quién es esto— y solo
 * cambia el nombre de la aplicación y sus enlaces.
 *
 * El año va desde el de creación hasta el de la versión, no hasta el del reloj.
 * Con el reloj, una página compilada en diciembre y abierta en enero no coincide
 * con lo que calcula el navegador, y React la rehace entera: se pierde el tema
 * claro.
 */
const AÑO_INICIAL = 2026;
const AÑO = Number(process.env.NEXT_PUBLIC_VERSION_FECHA?.slice(0, 4));
const AÑOS = AÑO > AÑO_INICIAL ? `${AÑO_INICIAL}–${AÑO}` : AÑO_INICIAL;
const AUTOR = 'Amir Sarmiento';

/**
 * El pie del portal. Va en el `layout`, así que sale en TODAS las pantallas
 * —incluidas login, registro, recuperar y poner-contraseña—, y esa es la
 * razón de que exista: hasta hoy las dos únicas direcciones del portal
 * estaban en la página de planes y en la política de privacidad, que no es
 * donde busca ayuda quien no consigue entrar a su cuenta.
 *
 * ── Por qué dejó de ser de servidor ──
 *
 * Lo era, y era una ventaja de verdad: no pesaba ni un byte en el paquete del
 * navegador. Pero el pie sale en TODAS las pantallas y estaba escrito solo en
 * castellano, así que era la línea sin traducir que más veces se lee de toda la
 * aplicación — y `useI18n` es un hook, que en un componente de servidor no
 * existe.
 *
 * El cambio cuesta unos cientos de bytes; el pie no tiene estado ni efectos,
 * solo lee el idioma. Es lo mismo que ya hacía `PieLegal` en Membresías.
 *
 * ── Cómo se reparte, y por qué cambia en el celular ───────────────────────
 *
 * En escritorio son dos bloques a los extremos (`justify-between`); en el
 * celular no caben en una fila, y `flex-wrap` los dejaba pegados a la
 * izquierda con la dirección de correo colgando fuera de la pantalla. Debajo
 * de `sm` la fila se convierte en **columna centrada**, que es la única forma
 * de que una lista de cuatro enlaces de anchos distintos no parezca rota.
 *
 * La dirección de soporte va **en su propia línea**, separada de su etiqueta:
 * «¿Necesitas ayuda? soporte@dinamyt.org» junto es un solo bloque de texto
 * demasiado largo para 320 px, y un correo partido por la mitad no se puede
 * ni leer ni copiar.
 */
/** 44 px de alto con pantalla táctil, como todo lo que se pulsa (estilos.css, «El pulgar»). */
const ENLACE = 'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

export function PieDePagina() {
  const { t } = useI18n();

  return (
    <footer className="border-t py-8 border-line">
      <div
        className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-4 text-center text-sm sm:flex-row sm:justify-between sm:gap-4 sm:px-6 sm:text-left text-muted"
      >
        {/* `translate="no"`: el traductor de Chrome convertía la marca en
            otra cosa (auditoría 002, nº 14). El idioma lo pone el
            diccionario, no el navegador. */}
        <span className="inline-flex items-center gap-2" translate="no">
          <img src="/logo.png" alt="" width={22} height={22} />
          {t('pie.marca')}
        </span>
        <nav className="flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:justify-end sm:gap-x-4 sm:gap-y-2">
          <span className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {/* Las tres claves existian desde el principio y NADIE las usaba:
                el pie imprimia los literales en espaniol al lado de un
                `t('pie.ayuda')` que si traducia. Media traduccion es peor que
                ninguna, porque nadie la busca. */}
            <Link href="/planes" className={ENLACE}>
              {t('pie.planes')}
            </Link>
            <Link href="/privacidad" className={ENLACE}>
              {t('pie.privacidad')}
            </Link>
            <a href={`${CAMPEONATOS_URL}/pantalla`} className={ENLACE}>
              {t('pie.resultados')}
            </a>
          </span>
          <a
            href={`mailto:${CORREO_SOPORTE}`}
            style={{ color: 'var(--gold)' }}
            className={`${ENLACE} inline-flex max-w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5`}
          >
            <Icono nombre="correo" />
            <span className="text-muted">{t('pie.ayuda')}</span>
            <span className="break-all">{CORREO_SOPORTE}</span>
          </a>
        </nav>
      </div>

      {/* El tema y el idioma, solo en las pantallas sin sesión (con sesión
          están en el menú de la cuenta). Ver el componente. */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <ControlesApariencia />
      </div>

      {/* La franja de derechos, separada por una raya: no es navegación, es un
          aviso legal, y va debajo de todo lo que sí se toca. */}
      <div
        className="mx-auto mt-6 max-w-6xl border-t px-4 pt-4 text-center sm:px-6 border-line text-muted"
      >
        <p className="text-xs">
          © {AÑOS} <strong className="text-ink">{AUTOR}</strong> ·{' '}
          {t('pie.derechos')}
        </p>
        <p className="mt-0.5 text-xs opacity-75">
          {t('pie.obra')}
        </p>
        {/* Lleva a la sección de la política que dice qué hace la IA aquí y
            qué no: la frase sola no contesta lo que quien la lee quiere saber. */}
        <p className="mt-0.5 text-xs opacity-75">
          <Link href="/privacidad#ia" className="underline underline-offset-2">
            {t('pie.ia')}
          </Link>
        </p>
        {/* La versión que está corriendo. Va aquí, al final del todo, porque no
            es algo que nadie venga a buscar — es algo que hace falta tener a
            mano el día que alguien dice «me sigue pasando». */}
        <p className="mt-1.5">
          <Version />
        </p>
      </div>
    </footer>
  );
}
