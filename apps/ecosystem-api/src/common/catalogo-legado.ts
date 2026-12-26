import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { grades, martialArts } from '../db/schema';

/** Identidad estable de la lista de los clubes existentes, migración 0025. */
export const LISTA_HAPKIDO_LOCAL = 'b1000000-0000-4000-8000-000000000001';

/**
 * Compatibilidad para clientes que todavía mandan el cinturón como texto.
 * Un color no identifica un grado entre asociaciones: solo enlazamos la lista
 * local de hapkido que esos clientes usan. Las demás artes quedan sin grado
 * enlazado hasta que el cliente permita elegir la lista correspondiente.
 */
export async function referenciasDelGradoLegado(
  discipline: string,
  nombre: string | null,
): Promise<{
  artId: string | null;
  gradeId: string | null;
  currentGradeOrder: number | null;
}> {
  const [arte] = await db
    .select({ id: martialArts.id })
    .from(martialArts)
    .where(eq(martialArts.slug, discipline))
    .limit(1);
  const [grado] =
    discipline === 'hapkido' && nombre !== null
      ? await db
          .select({ id: grades.id, sortOrder: grades.sortOrder })
          .from(grades)
          .where(
            and(
              eq(grades.listId, LISTA_HAPKIDO_LOCAL),
              eq(grades.name, nombre),
              eq(grades.isActive, true),
            ),
          )
          .limit(1)
      : [];
  return {
    artId: arte?.id ?? null,
    gradeId: grado?.id ?? null,
    currentGradeOrder: grado?.sortOrder ?? null,
  };
}
