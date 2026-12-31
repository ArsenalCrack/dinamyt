import {
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { aca } from './_schema';
import { clubs } from './clubes';
import { martialArts, grades } from './artes';

// ── Personas, matrícula y avance de grado ────────────────────────────────────

/** Espejo de la persona del ecosistema (RF-ACA-05/26). Lo que es en cada club
 *  está en `club_members`. */
export const academyUsers = aca.table(
  'academy_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** UUID de la persona en el ecosistema (sin FK entre bases). */
    ecosystemUserId: uuid('ecosystem_user_id').notNull(),
    fullName: varchar('full_name', { length: 200 }),
    email: varchar('email', { length: 200 }),
    avatarUrl: text('avatar_url'),
    /**
     * Zona horaria IANA de la persona, espejada del token del ecosystem.
     *
     * Academy no la pregunta ni la elige. Existe porque hay textos que se
     * escriben en el SERVIDOR, cuando la persona no está delante —el aviso de
     * «evaluación nueva, vence el …»—, y ahí no hay navegador que ponga la
     * hora buena: salían con la del VPS para todo el mundo.
     */
    timezone: varchar('timezone', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (t) => [uniqueIndex('uq_academy_user').on(t.ecosystemUserId)],
);

/** Un alumno en un arte de un club. Nace, cambia de cinturón y se apaga con lo
 *  que diga el portal. Ve el material de su cinturón y de los anteriores
 *  (RF-ACA-14). */
export const enrollments = aca.table(
  'enrollments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clubId: uuid('club_id')
      .notNull()
      .references(() => clubs.id),
    studentUserId: uuid('student_user_id').notNull(),
    martialArtId: uuid('martial_art_id')
      .notNull()
      .references(() => martialArts.id),
    /** Su cinturón en la lista que usa el club. Vacío: no tiene ninguno, o el
     *  que tiene no está en esa lista; `beltName` dice cuál de las dos. */
    currentGradeId: uuid('current_grade_id').references(() => grades.id),
    /** Cómo se llama su cinturón en el portal. Vacío: no tiene. */
    beltName: varchar('belt_name', { length: 80 }),
    /** `false`: ya no lo entrena en este club. Su historia se conserva. */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (t) => [uniqueIndex('uq_enrollment').on(t.clubId, t.studentUserId, t.martialArtId)],
);

/** Historial INMUTABLE de avances de grado (RF-ACA-23/24 y requisito
 *  transversal del ecosistema): los nombres se guardan como snapshot de texto
 *  para que el historial muestre el estado AL MOMENTO del avance aunque el
 *  catálogo cambie después. */
export const gradeAdvancements = aca.table('grade_advancements', {
  id: uuid('id').primaryKey().defaultRandom(),
  enrollmentId: uuid('enrollment_id')
    .notNull()
    .references(() => enrollments.id),
  fromGradeId: uuid('from_grade_id'),
  toGradeId: uuid('to_grade_id').notNull(),
  /** Snapshots inmutables (texto, no FK). */
  fromGradeName: varchar('from_grade_name', { length: 80 }),
  toGradeName: varchar('to_grade_name', { length: 80 }).notNull(),
  approvedByUserId: uuid('approved_by_user_id').notNull(),
  approvedByName: varchar('approved_by_name', { length: 200 }),
  notes: text('notes'),
  /** Ruta relativa del certificado oficial subido por el maestro (PDF/imagen).
   *  Null si aún no se ha subido. Se sirve vía /files/<ruta>. */
  certificateUrl: text('certificate_url'),
  advancedAt: timestamp('advanced_at').defaultNow(),
});
