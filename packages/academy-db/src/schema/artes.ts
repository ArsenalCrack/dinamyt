import {
  uuid,
  varchar,
  boolean,
  integer,
  timestamp,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { aca } from './_schema';
import { clubs } from './clubes';

// ── Artes y listas de cinturones ─────────────────────────────────────────────
// Copia del catálogo del portal: qué artes enseña un club y con qué lista se
// decide allí.

/** Un arte marcial. Se reconoce por su `slug`, el mismo del portal. */
export const martialArts = aca.table('martial_arts', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

/** Una lista de cinturones. La de una federación la usan varios clubes. */
export const gradeLists = aca.table('grade_lists', {
  /** El id de la lista en el portal. */
  id: uuid('id').primaryKey(),
  martialArtId: uuid('martial_art_id')
    .notNull()
    .references(() => martialArts.id),
  name: varchar('name', { length: 200 }).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

/** Un cinturón de una lista. */
export const grades = aca.table(
  'grades',
  {
    /** El id del cinturón en el portal: no cambia al renombrarlo ni moverlo. */
    id: uuid('id').primaryKey(),
    gradeListId: uuid('grade_list_id')
      .notNull()
      .references(() => gradeLists.id),
    name: varchar('name', { length: 80 }).notNull(),
    /** Su lugar en la lista, de menor a mayor. */
    orderIndex: integer('order_index').notNull(),
    color: varchar('color', { length: 7 }).notNull(),
    secondaryColor: varchar('secondary_color', { length: 7 }),
    pattern: varchar('pattern', { length: 20 }).notNull().default('solid'),
    /** `false`: lo quitaron de la lista. */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (t) => [index('ix_grade_list').on(t.gradeListId)],
);

/** Un arte que enseña un club, y la lista que usa. */
export const clubArts = aca.table(
  'club_arts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clubId: uuid('club_id')
      .notNull()
      .references(() => clubs.id),
    martialArtId: uuid('martial_art_id')
      .notNull()
      .references(() => martialArts.id),
    /** Vacío: el club enseña este arte sin cinturones. */
    gradeListId: uuid('grade_list_id').references(() => gradeLists.id),
    /** `false`: ya no lo enseña. Lo publicado queda guardado y vuelve con él. */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (t) => [uniqueIndex('uq_club_art').on(t.clubId, t.martialArtId)],
);

/** Las artes de un maestro en un club. Sin ninguna fila, las enseña todas. */
export const teacherMartialArts = aca.table(
  'teacher_martial_arts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clubId: uuid('club_id')
      .notNull()
      .references(() => clubs.id),
    /** UUID del maestro en el ecosistema (sin FK entre bases). */
    teacherUserId: uuid('teacher_user_id').notNull(),
    martialArtId: uuid('martial_art_id')
      .notNull()
      .references(() => martialArts.id),
    /** Quién hizo la asignación (admin), para auditoría. */
    assignedByUserId: uuid('assigned_by_user_id'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (t) => [uniqueIndex('uq_teacher_art').on(t.clubId, t.teacherUserId, t.martialArtId)],
);
