import type { FastifyInstance } from 'fastify';
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import {
  martialArts,
  enrollments,
  gradeAdvancements,
  clubMembers,
  clubs,
  contents,
  contentViews,
  evaluations,
  attempts,
  academyUsers,
  type Db,
} from '@dinamyt/academy-db';
import { suCinturon, type JwtPayload } from '@dinamyt/shared';
import { requireAcademy } from '../plugins/auth';
import { exigirMaestroDe, type EnAcademy } from '../lib/users';
import {
  esParaEstosGrados,
  esUuid,
  matriculasDe,
  porElQueVa,
  type ArteDelClub,
  type Matricula,
} from '../lib/enrollments';
import { loDelArte } from '../lib/publicar';
import { Rechazo } from '../lib/rechazo';
import { notificar } from '../lib/notify';
import { registrarActividad } from '../lib/activity';

/**
 * Cómo va cada alumno en un arte del club: cuánto ha visto del material de su
 * cinturón, cuántas evaluaciones tiene calificadas y cuándo ascendió.
 */
async function comoVan(db: Db, clubId: string, arte: ArteDelClub, matriculas: Matricula[]) {
  const alumnos = matriculas.map((m) => m.studentUserId);
  const unidades = await db
    .select({ id: contents.id, gradeId: contents.gradeId })
    .from(contents)
    .where(loDelArte(contents, clubId, arte.id));
  const vistas = await db
    .select({ contentId: contentViews.contentId, alumno: contentViews.studentUserId })
    .from(contentViews)
    .where(
      and(
        inArray(contentViews.contentId, unidades.map((u) => u.id)),
        inArray(contentViews.studentUserId, alumnos),
      ),
    );
  const calificadas = await db
    .select({ alumno: attempts.studentUserId, total: count() })
    .from(attempts)
    .innerJoin(evaluations, eq(evaluations.id, attempts.evaluationId))
    .where(
      and(
        eq(evaluations.clubId, clubId),
        eq(evaluations.martialArtId, arte.id),
        eq(attempts.status, 'CALIFICADO'),
        inArray(attempts.studentUserId, alumnos),
      ),
    )
    .groupBy(attempts.studentUserId);
  const ultimos = await db
    .selectDistinctOn([gradeAdvancements.enrollmentId])
    .from(gradeAdvancements)
    .where(inArray(gradeAdvancements.enrollmentId, matriculas.map((m) => m.id)))
    .orderBy(gradeAdvancements.enrollmentId, desc(gradeAdvancements.advancedAt));

  const yaVio = new Set(vistas.map((v) => `${v.alumno}:${v.contentId}`));
  return matriculas.map(({ id, studentUserId, currentGradeId }) => {
    const va = porElQueVa(arte, currentGradeId);
    const suyas = unidades.filter((u) => esParaEstosGrados(u.gradeId, va ? [va] : []));
    const vistos = suyas.filter((u) => yaVio.has(`${studentUserId}:${u.id}`)).length;
    const total = suyas.length;
    const ultimo = ultimos.find((a) => a.enrollmentId === id);
    return {
      progresoContenido: {
        total,
        vistos,
        pct: total ? Math.round((100 * vistos) / total) : 0,
      },
      evaluacionesCompletadas:
        calificadas.find((c) => c.alumno === studentUserId)?.total ?? 0,
      ultimoAvance: ultimo ? { id: ultimo.id, fecha: ultimo.advancedAt } : null,
    };
  });
}

/** Los clubes entre los que puede cambiar quien pregunta. El super admin, además
 *  de los suyos, todos los que ya hay en Academy. */
async function susClubes(db: Db, { academy_clubs: suyos = [], is_super_admin }: JwtPayload) {
  if (!is_super_admin) return suyos;
  const todos = await db.select({ id: clubs.id, name: clubs.name }).from(clubs);
  return [...todos, ...suyos.filter((c) => !todos.some((t) => t.id === c.id))].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/** Los cinturones viven en el portal, y allí los pone quien gestiona el club. */
function exigirQueAscienda({ puedeAscender }: EnAcademy) {
  if (!puedeAscender)
    throw new Rechazo(
      403,
      'Las artes y los cinturones de un alumno los pone quien gestiona el club.',
    );
}

/** Progreso, matrícula y certificación de grado (RF-ACA-22..25, RF-ACA-04). */
export async function progressRoutes(app: FastifyInstance) {
  // ── GET /me — quién es, en qué club está y qué entrena en él ──────────────
  app.get('/me', { preHandler: requireAcademy() }, async (req) => {
    const { usuario, club, rol, puedeAscender, sub } = req.academy!;
    const entrena = await matriculasDe(req.server.db, club.id, sub);
    return {
      usuario,
      club,
      clubes: await susClubes(req.server.db, req.user!),
      rol,
      puedeAscender,
      matriculas: entrena.map(({ matricula, arte, grado }) => ({
        id: matricula.id,
        martialArtId: arte.id,
        arteNombre: arte.name,
        cinturon: matricula.beltName,
        grado,
      })),
    };
  });

  // ── GET /progress/me — panel del estudiante (RF-ACA-22/24) ────────────────
  app.get('/progress/me', { preHandler: requireAcademy() }, async (req) => {
    const db = req.server.db;
    const { club, sub } = req.academy!;
    const resultado = [];
    for (const { matricula, arte, grado, accesibles } of await matriculasDe(db, club.id, sub)) {
      const [{ progresoContenido }] = await comoVan(db, club.id, arte, [matricula]);

      // Evaluaciones de su cinturón con el mejor intento (RF-ACA-22).
      const evals = await db
        .select()
        .from(evaluations)
        .where(loDelArte(evaluations, club.id, arte.id, accesibles.slice(-1)))
        .orderBy(asc(evaluations.createdAt));
      const intentos = await db
        .select()
        .from(attempts)
        .where(
          and(
            eq(attempts.studentUserId, sub),
            inArray(attempts.evaluationId, evals.map((e) => e.id)),
          ),
        );
      const evaluacionesPanel = evals.map((e) => {
        const propios = intentos.filter((a) => a.evaluationId === e.id);
        const notas = propios
          .map((a) => (a.finalScore === null ? null : parseFloat(a.finalScore)))
          .filter((n): n is number => n !== null);
        return {
          id: e.id,
          title: e.title,
          intentosUsados: propios.length,
          maxAttempts: e.maxAttempts,
          mejorNota: notas.length ? Math.max(...notas) : null,
          pendienteRevision: propios.some((a) => a.status === 'ENVIADO'),
        };
      });

      // Historial INMUTABLE de grados (RF-ACA-24): snapshots de texto.
      const historial = await db
        .select()
        .from(gradeAdvancements)
        .where(eq(gradeAdvancements.enrollmentId, matricula.id))
        .orderBy(desc(gradeAdvancements.advancedAt));

      resultado.push({
        matriculaId: matricula.id,
        arte,
        cinturon: matricula.beltName,
        grado,
        progresoContenido,
        evaluaciones: evaluacionesPanel,
        historial,
      });
    }
    return resultado;
  });

  // ── GET /enrollments/candidatos — alumnos del club que no entrenan un arte ─
  app.get(
    '/enrollments/candidatos',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { martialArtId } = req.query as { martialArtId?: string };
      const db = req.server.db;
      const { club } = req.academy!;
      await exigirMaestroDe(db, req.academy!, martialArtId);
      const alumnos = await db
        .select({
          userId: clubMembers.userId,
          fullName: academyUsers.fullName,
          email: academyUsers.email,
          avatarUrl: academyUsers.avatarUrl,
        })
        .from(clubMembers)
        .innerJoin(academyUsers, eq(academyUsers.ecosystemUserId, clubMembers.userId))
        .where(
          and(
            eq(clubMembers.clubId, club.id),
            eq(clubMembers.isActive, true),
            eq(clubMembers.role, 'student'),
          ),
        )
        .orderBy(asc(academyUsers.fullName));
      const mats = await db
        .select({
          userId: enrollments.studentUserId,
          arteId: enrollments.martialArtId,
          arte: martialArts.name,
        })
        .from(enrollments)
        .innerJoin(martialArts, eq(martialArts.id, enrollments.martialArtId))
        .where(and(eq(enrollments.clubId, club.id), eq(enrollments.isActive, true)));
      return alumnos.flatMap((alumno) => {
        const suyas = mats.filter((m) => m.userId === alumno.userId);
        return suyas.some((m) => m.arteId === martialArtId)
          ? []
          : [{ ...alumno, entrena: suyas.map((m) => m.arte) }];
      });
    },
  );

  // ── POST /enrollments — decir que un alumno entrena un arte ───────────────
  // Se escribe en el portal, que es de donde sale. Con un solo arte en el club
  // no hace falta: todos entrenan esa.
  app.post(
    '/enrollments',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const { martialArtId, studentUserId } = (req.body ?? {}) as {
        martialArtId?: string;
        studentUserId?: string;
      };
      if (!esUuid(studentUserId)) {
        return reply.code(422).send({ error: 'Elige al alumno.' });
      }
      const { db, portal, clubes } = req.server;
      const { club, token } = req.academy!;
      const arte = await exigirMaestroDe(db, req.academy!, martialArtId);
      exigirQueAscienda(req.academy!);
      await portal.ponerCinturon({ userId: studentUserId, art: arte.slug }, token);
      clubes.olvidar(club.id);
      await clubes.alDia(club.id, req.user!, token);
      return reply.code(201).send({ ok: true });
    },
  );

  // ── POST /enrollments/:id/advance — certificar avance (RF-ACA-23) ─────────
  // El cinturón se pone en el portal. Si allí dicen que no, aquí no pasa nada.
  // La fecha «Entrena desde» no se toca: es de cuando empezó, no de este examen.
  app.post(
    '/enrollments/:id/advance',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (!esUuid(id)) return reply.code(400).send({ error: 'Id inválido.' });
      const { toGradeId, notes } = (req.body ?? {}) as { toGradeId?: string; notes?: string };
      const { db, portal, clubes } = req.server;
      const quien = req.academy!;
      const { club } = quien;
      exigirQueAscienda(quien);

      const { avance, matricula } = await db.transaction(async (tx) => {
        // Con el club bloqueado nadie copia ni asciende a la vez. `no key`: lo
        // que solo apunta al club, como un aviso, sigue entrando.
        await tx.select().from(clubs).where(eq(clubs.id, club.id)).for('no key update');
        const [matricula] = await tx
          .select()
          .from(enrollments)
          .where(
            and(
              eq(enrollments.id, id),
              eq(enrollments.clubId, club.id),
              eq(enrollments.isActive, true),
            ),
          );
        if (!matricula) throw new Rechazo(404, 'Ese alumno ya no entrena esa arte en este club.');
        const arte = await exigirMaestroDe(tx, quien, matricula.martialArtId);
        const nuevo = arte.grados.find((g) => g.id === toGradeId);
        if (!nuevo) throw new Rechazo(422, 'Elige un cinturón de la lista del club.');
        const actual = arte.grados.find((g) => g.id === matricula.currentGradeId);
        if (actual && nuevo.orderIndex < actual.orderIndex)
          throw new Rechazo(
            422,
            'Es más bajo que el que tiene. Si hubo un error, corrígelo en el portal.',
          );

        // Puede tenerlo sin que aquí conste: porque se lo pusieron en el portal, o
        // porque al ascender se perdió la respuesta. Entonces se escribe ahora, y
        // viene del último que sí consta.
        const [ultimo] = await tx
          .select()
          .from(gradeAdvancements)
          .where(eq(gradeAdvancements.enrollmentId, id))
          .orderBy(desc(gradeAdvancements.advancedAt))
          .limit(1);
        const yaLoTiene = actual?.id === nuevo.id;
        if (yaLoTiene && ultimo && suCinturon([nuevo], ultimo.toGradeId, ultimo.toGradeName))
          throw new Rechazo(409, 'Ya tiene ese cinturón.');

        await tx
          .update(enrollments)
          .set({ currentGradeId: nuevo.id, beltName: nuevo.name, updatedAt: new Date() })
          .where(eq(enrollments.id, id));
        // Historial inmutable: nombres snapshot al momento del avance.
        const [avance] = await tx
          .insert(gradeAdvancements)
          .values({
            enrollmentId: id,
            fromGradeId: yaLoTiene ? ultimo?.toGradeId : matricula.currentGradeId,
            fromGradeName: yaLoTiene ? ultimo?.toGradeName : matricula.beltName,
            toGradeId: nuevo.id,
            toGradeName: nuevo.name,
            approvedByUserId: quien.sub,
            approvedByName: quien.usuario.fullName,
            notes: notes?.trim() || null,
          })
          .returning();

        // De último: si dice que no, o no contesta, aquí no queda nada escrito.
        await portal.ponerCinturon(
          { userId: matricula.studentUserId, art: arte.slug, gradeId: nuevo.id },
          quien.token,
        );
        // Lo que alguien esté trayendo del portal ahora mismo es de antes.
        clubes.olvidar(club.id);
        return { avance, matricula };
      });

      // Bitácora del ascenso (queda en el historial del maestro).
      await registrarActividad(db, {
        clubId: club.id,
        userId: matricula.studentUserId,
        type: 'avance_grado',
        detail: avance.fromGradeName
          ? `Ascendió de ${avance.fromGradeName} a ${avance.toGradeName}`
          : `Recibió el cinturón ${avance.toGradeName}`,
        martialArtId: matricula.martialArtId,
        refId: avance.id,
      });

      // ¡Nuevo cinturón! El estudiante se entera al instante.
      await notificar(db, club.id, [matricula.studentUserId], {
        type: 'avance_grado',
        title: `🥋 ¡Ascendiste a ${avance.toGradeName}!`,
        body: avance.notes,
        link: '/progreso',
      });
      return reply.code(201).send(avance);
    },
  );

  // ── GET /progress/students — seguimiento grupal (RF-ACA-25) ───────────────
  app.get(
    '/progress/students',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { martialArtId, gradeId } = req.query as {
        martialArtId?: string;
        gradeId?: string;
      };
      const db = req.server.db;
      const { club } = req.academy!;
      const arte = await exigirMaestroDe(db, req.academy!, martialArtId);

      const todas = await db
        .select({
          matricula: enrollments,
          fullName: academyUsers.fullName,
          email: academyUsers.email,
          avatarUrl: academyUsers.avatarUrl,
        })
        .from(enrollments)
        .innerJoin(academyUsers, eq(academyUsers.ecosystemUserId, enrollments.studentUserId))
        .where(
          and(
            eq(enrollments.clubId, club.id),
            eq(enrollments.martialArtId, arte.id),
            eq(enrollments.isActive, true),
          ),
        )
        .orderBy(asc(academyUsers.fullName));
      // Quien no tiene cinturón va con los del primero, igual que en lo que ve.
      const filas = todas
        .map((f) => ({ ...f, va: porElQueVa(arte, f.matricula.currentGradeId) }))
        .filter((f) => !gradeId || f.va?.id === gradeId)
        .sort((a, b) => (a.va?.orderIndex ?? 0) - (b.va?.orderIndex ?? 0));
      const progreso = await comoVan(db, club.id, arte, filas.map((f) => f.matricula));
      return filas.map(({ matricula, fullName, email, avatarUrl }, i) => ({
        id: matricula.id,
        studentUserId: matricula.studentUserId,
        fullName,
        email,
        avatarUrl,
        cinturon: matricula.beltName,
        grado: arte.grados.find((g) => g.id === matricula.currentGradeId) ?? null,
        ...progreso[i],
      }));
    },
  );

  // ── GET /notas — libreta de calificaciones del PROPIO estudiante ──────────
  // Todas sus notas en el club: intentos de evaluaciones, con la observación
  // general del maestro.
  app.get('/notas', { preHandler: requireAcademy() }, async (req) => {
    const db = req.server.db;
    const { club, sub } = req.academy!;
    const filas = await db
      .select({
        id: attempts.id,
        attemptNumber: attempts.attemptNumber,
        status: attempts.status,
        mcScore: attempts.mcScore,
        evidenceScore: attempts.evidenceScore,
        finalScore: attempts.finalScore,
        teacherComment: attempts.teacherComment,
        gradeNameSnapshot: attempts.gradeNameSnapshot,
        submittedAt: attempts.submittedAt,
        gradedAt: attempts.gradedAt,
        evaluacion: evaluations.title,
        kind: evaluations.kind,
        maxAttempts: evaluations.maxAttempts,
        arteNombre: martialArts.name,
      })
      .from(attempts)
      .innerJoin(evaluations, eq(evaluations.id, attempts.evaluationId))
      .innerJoin(martialArts, eq(martialArts.id, evaluations.martialArtId))
      .where(and(eq(evaluations.clubId, club.id), eq(attempts.studentUserId, sub)))
      .orderBy(desc(attempts.submittedAt));
    return { evaluaciones: filas };
  });

  // ── GET /users/:id/academy-summary — perfil unificado (RF-ACA-04) ─────────
  // Cómo va una persona en el club: la suya, o la de un alumno para quien
  // enseña en él. La consumirá el portal.
  app.get('/users/:id/academy-summary', { preHandler: requireAcademy() }, async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!esUuid(id)) return reply.code(400).send({ error: 'Id inválido.' });
    const db = req.server.db;
    const { club, sub, rol } = req.academy!;
    if (id !== sub && rol === 'student') {
      return reply.code(403).send({ error: 'No puedes ver el resumen de otra persona.' });
    }
    const artes = [];
    for (const { matricula, arte } of await matriculasDe(db, club.id, id)) {
      const [va] = await comoVan(db, club.id, arte, [matricula]);
      artes.push({
        arteMarcial: arte.name,
        cinturonActual: matricula.beltName,
        evaluacionesCompletadas: va.evaluacionesCompletadas,
        ultimoAvanceDeGrado: va.ultimoAvance?.fecha ?? null,
        matriculadoEl: matricula.createdAt,
      });
    }
    return { userId: id, artes };
  });
}
