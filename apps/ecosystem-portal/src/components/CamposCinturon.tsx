'use client';

import Link from 'next/link';
import { useId } from 'react';
import { fondoCinturon } from '@dinamyt/shared';
import {
  EL_QUE_TIENE,
  NO_LO_ENTRENA,
  SIN_CINTURON,
  type useCinturones,
} from '@/lib/cinturones';
import { useI18n } from '@/lib/i18n';
import { hoyISO } from '@/lib/validacion';
import { CampoFecha } from '@/components/CampoFecha';
import { SelectMenu } from '@/components/SelectMenu';

/**
 * El cinturón y «entrena desde», una pareja por cada arte de sus clubes. Van
 * dentro de una rejilla de dos columnas.
 *
 * Con una sola arte son los dos campos de siempre. Con varias, el campo se
 * llama como el arte, y se puede decir que no la entrena.
 */
export function CamposCinturon({
  cinturones: { artes, varias, cambiar },
  etiqueta,
  ayudaDesde,
}: {
  cinturones: ReturnType<typeof useCinturones>;
  /** Cómo se llama el campo cuando solo hay un arte. */
  etiqueta: string;
  ayudaDesde?: string;
}) {
  const { t } = useI18n();
  const id = useId();

  if (!artes.length) {
    return (
      <p className="text-sm text-muted sm:col-span-2">
        {t('perfil.clubSinArtes')}{' '}
        <Link href="/mi-organizacion" className="text-gold underline">
          {t('perfil.elegirArtes')}
        </Link>
      </p>
    );
  }

  return artes.map(({ arte, suya, ahora }) => {
    const usaCinturones = arte.lists.length > 0;
    const opciones = [
      ...(varias ? [{ valor: NO_LO_ENTRENA, etiqueta: t('perfil.noLoEntrena') }] : []),
      {
        valor: SIN_CINTURON,
        etiqueta: t(usaCinturones ? 'perfil.sinCinturon' : 'perfil.loEntrena'),
      },
      ...(ahora.grado === EL_QUE_TIENE
        ? [{ valor: EL_QUE_TIENE, etiqueta: suya?.currentGrade ?? '' }]
        : []),
      ...arte.lists.flatMap((lista) =>
        lista.grades.map((g) => ({
          valor: g.id,
          etiqueta: arte.lists.length > 1 ? `${g.name} · ${lista.name}` : g.name,
          punto: fondoCinturon(g),
        })),
      ),
    ];
    const deCual = varias ? `: ${arte.name}` : '';
    return (
      <div
        key={arte.slug}
        className={varias ? 'grid gap-4 sm:col-span-2 sm:grid-cols-2' : 'contents'}
      >
        {(usaCinturones || varias) && (
          <div className="block text-sm">
            <label htmlFor={`${id}-${arte.slug}`} className="text-muted">
              {varias ? arte.name : etiqueta}
            </label>
            <div className="mt-1">
              <SelectMenu
                id={`${id}-${arte.slug}`}
                valor={ahora.grado}
                onChange={(grado) => cambiar(arte.slug, { grado })}
                opciones={opciones}
                etiquetaAria={`${etiqueta}${deCual}`}
              />
            </div>
          </div>
        )}
        {ahora.grado !== NO_LO_ENTRENA && (
          <div className="block text-sm">
            <span className="text-muted">{t('perfil.entrenaDesde')}</span>
            <div className="mt-1">
              <CampoFecha
                valor={ahora.desde}
                onChange={(desde) => cambiar(arte.slug, { desde })}
                min="1950-01-01"
                max={hoyISO()}
                etiquetaAria={`${t('perfil.entrenaDesde')}${deCual}`}
              />
            </div>
            {ayudaDesde && <span className="mt-1 block text-xs text-muted">{ayudaDesde}</span>}
          </div>
        )}
      </div>
    );
  });
}
