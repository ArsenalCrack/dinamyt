import type { FastifyInstance } from 'fastify';
import { and, asc, eq, getTableColumns } from 'drizzle-orm';
import { contents, contentViews, grades, type Db } from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import type { EnAcademy } from '../lib/users';
import { esUuid } from '../lib/enrollments';
import {
  destino,
  loVisible,
  publicadoParaEditar,
  publicadoParaVer,
  type Destino,
} from '../lib/publicar';
import { Rechazo } from '../lib/rechazo';
import { notificar, estudiantesDe } from '../lib/notify';
import { registrarActividad } from '../lib/activity';
import { guardarArchivoSeguro, borrarArchivoSubido, type ClaseArchivo } from '../lib/uploads';
import { esEnlace } from '../lib/rutas';

const TIPOS = ['documento', 'video', 'imagen', 'texto'] as const;
type TipoContenido = (typeof TIPOS)[number];

interface ContenidoBody {
  martialArtId: string;
  /** `null`: para todos los cinturones. */
  gradeId: string | null;
  title: string;
  description?: string | null;
  type: TipoContenido;
  url?: string | null;
  body?: string | null;
  orderIndex?: number;
}

/**
 * El enlace de una unidad. Un archivo entra solo por `/contents/upload`: con su
 * ruta escrita aquí, un club podría abrir el de otro.
 */
function enlace(url: string | null | undefined): string {
  const limpio = url?.trim() ?? '';
  if (!esEnlace(limpio))
    throw new Rechazo(422, 'Documento, video e imagen necesitan un enlace (https://…).');
  return limpio;
}

/** Borra el archivo de una unidad que ya no lo usa. Un enlace no es nuestro. */
async function borrarSuArchivo({ url }: { url: string | null }) {
  if (url && !esEnlace(url)) await borrarArchivoSubido(url);
}

/** Guarda la unidad y se la anuncia a los alumnos para los que es. */
async function publicarUnidad(
  db: Db,
  { club, sub }: EnAcademy,
  { arte, gradeId }: Destino,
  unidad: Pick<
    typeof contents.$inferInsert,
    'title' | 'description' | 'type' | 'url' | 'body' | 'orderIndex'
  >,
) {
  const [creada] = await db
    .insert(contents)
    .values({
      ...unidad,
      clubId: club.id,
      martialArtId: arte.id,
      gradeId,
      createdByUserId: sub,
    })
    .returning();
  await notificar(db, club.id, await estudiantesDe(db, club.id, arte, gradeId), {
    type: 'material_nuevo',
    title: `📚 Material nuevo: ${creada.title}`,
    link: '/aprender',
  });
  return creada;
}

/** Contenidos por grado (RF-ACA-10..15). */
export async function contentsRoutes(app: FastifyInstance) {
  // ── GET /contents?martialArtId= — según el rol ─────────────────────────────
  // Estudiante: SOLO su grado actual y los anteriores, con flag `visto`
  // (RF-ACA-14/15). Maestro/admin: todo el contenido del arte (gestión).
  app.get('/contents', { preHandler: requireAcademy() }, async (req, reply) => {
    const { martialArtId, gradeId } = req.query as {
      martialArtId?: string;
      gradeId?: string;
    };
    if (gradeId && !esUuid(gradeId)) {
      return reply.code(400).send({ error: 'gradeId inválido.' });
    }
    const db = req.server.db;
    const quien = req.academy!;
    const { visible, entrena } = await loVisible(db, quien, contents, martialArtId);
    const unidades = await db
      .select({
        ...getTableColumns(contents),
        /** También si es de un cinturón que la lista del club ya no trae. */
        gradoNombre: grades.name,
        vista: contentViews.id,
      })
      .from(contents)
      .leftJoin(grades, eq(grades.id, contents.gradeId))
      .leftJoin(
        contentViews,
        and(
          eq(contentViews.contentId, contents.id),
          eq(contentViews.studentUserId, quien.sub),
        ),
      )
      .where(and(visible, gradeId ? eq(contents.gradeId, gradeId) : undefined))
      .orderBy(asc(contents.orderIndex), asc(contents.createdAt));
    const contenidos = unidades.map(({ vista, ...u }) => ({ ...u, visto: vista !== null }));
    if (!entrena) return { contenidos };
    return {
      cinturon: entrena.matricula.beltName,
      gradoActual: entrena.grado,
      gradosAccesibles: entrena.accesibles,
      contenidos,
    };
  });

  // ── POST /contents — crear unidad (maestro del arte / admin, RF-ACA-10/12) ─
  app.post(
    '/contents',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const body = req.body as ContenidoBody;
      if (!body.title?.trim()) {
        return reply.code(422).send({ error: 'La unidad necesita un título.' });
      }
      if (!TIPOS.includes(body.type)) {
        return reply.code(422).send({ error: 'Tipo de contenido inválido.' });
      }
      if (body.type === 'texto' && !body.body?.trim()) {
        return reply.code(422).send({ error: 'El contenido de texto necesita un cuerpo.' });
      }
      const url = body.type === 'texto' ? null : enlace(body.url);
      const db = req.server.db;
      const quien = req.academy!;
      const para = await destino(db, quien, body.martialArtId, body.gradeId);
      const unidad = await publicarUnidad(db, quien, para, {
        title: body.title.trim(),
        description: body.description ?? null,
        type: body.type,
        url,
        body: body.body ?? null,
        orderIndex: body.orderIndex ?? 0,
      });
      return reply.code(201).send(unidad);
    },
  );

  // ── POST /contents/upload — crear unidad SUBIENDO el archivo (multipart) ──
  // El maestro sube el video/documento/imagen desde su equipo o celular; el
  // archivo pasa por la validación de seguridad (extensión + firma + tamaño).
  app.post(
    '/contents/upload',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const db = req.server.db;
      const quien = req.academy!;
      const campos: Record<string, string | undefined> = {};
      let archivo: { rel: string; clase: ClaseArchivo } | null = null;
      let para: Destino;
      try {
        for await (const parte of req.parts()) {
          if (parte.type === 'file') {
            archivo = await guardarArchivoSeguro(parte, 'contenidos', [
              'video',
              'imagen',
              'documento',
            ]);
          } else {
            campos[parte.fieldname] = String(parte.value ?? '');
          }
        }
        if (!campos.title?.trim()) throw new Rechazo(422, 'La unidad necesita un título.');
        if (!archivo) throw new Rechazo(422, 'Adjunta el archivo (video, imagen o PDF).');
        para = await destino(db, quien, campos.martialArtId, campos.gradeId);
      } catch (err) {
        // El archivo ya se guardó y no se va a usar: fuera del disco.
        if (archivo) await borrarArchivoSubido(archivo.rel);
        throw err;
      }

      const unidad = await publicarUnidad(db, quien, para, {
        title: campos.title.trim(),
        description: campos.description || null,
        type: archivo.clase, // video | imagen | documento
        url: archivo.rel, // ruta relativa: la web la sirve desde /files
        orderIndex: parseInt(campos.orderIndex ?? '0', 10) || 0,
      });
      return reply.code(201).send(unidad);
    },
  );

  // ── PATCH /contents/:id — editar/ordenar (RF-ACA-13) ──────────────────────
  app.patch(
    '/contents/:id',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = req.body as Partial<ContenidoBody>;
      const db = req.server.db;
      const quien = req.academy!;

      const existente = await publicadoParaEditar(db, quien, contents, id);
      const url =
        body.url === undefined || body.url === existente.url ? existente.url : enlace(body.url);
      const [unidad] = await db
        .update(contents)
        .set({
          ...(typeof body.title === 'string' &&
            body.title.trim() && { title: body.title.trim() }),
          ...(body.description !== undefined && { description: body.description }),
          url,
          ...(body.body !== undefined && { body: body.body }),
          ...(body.orderIndex !== undefined && { orderIndex: body.orderIndex }),
          ...(body.gradeId !== undefined && {
            gradeId: (await destino(db, quien, existente.martialArtId, body.gradeId)).gradeId,
          }),
          updatedAt: new Date(),
        })
        .where(eq(contents.id, id))
        .returning();
      if (url !== existente.url) await borrarSuArchivo(existente);
      return unidad;
    },
  );

  // ── DELETE /contents/:id — soft delete: NO toca evaluaciones (RF-ACA-13) ──
  app.delete(
    '/contents/:id',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { id } = req.params as { id: string };
      const db = req.server.db;
      const quien = req.academy!;
      const unidad = await publicadoParaEditar(db, quien, contents, id);
      await db
        .update(contents)
        .set({ isDeleted: true, updatedAt: new Date() })
        .where(eq(contents.id, id));
      await borrarSuArchivo(unidad);
      return { ok: true };
    },
  );

  // ── POST /contents/:id/view — marcar visto la primera vez (RF-ACA-15) ─────
  app.post(
    '/contents/:id/view',
    { preHandler: requireAcademy(['student']) },
    async (req) => {
      const { id } = req.params as { id: string };
      const db = req.server.db;
      const quien = req.academy!;
      const { fila: unidad } = await publicadoParaVer(db, quien, contents, id);

      // Idempotente: la restricción única ignora vistas repetidas.
      const insertadas = await db
        .insert(contentViews)
        .values({ contentId: id, studentUserId: quien.sub })
        .onConflictDoNothing()
        .returning();
      // Bitácora solo en la PRIMERA vista (las repetidas no cuentan).
      if (insertadas.length > 0) {
        await registrarActividad(db, {
          clubId: quien.club.id,
          userId: quien.sub,
          type: 'contenido_visto',
          detail: `Vio «${unidad.title}»`,
          martialArtId: unidad.martialArtId,
          refId: unidad.id,
        });
      }
      return { ok: true };
    },
  );
}
