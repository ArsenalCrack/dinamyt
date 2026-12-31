import {
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { aca, rolAcademyEnum } from './_schema';

// ── Los clubes y su gente ────────────────────────────────────────────────────
// Copia de lo que hay en el portal; la trae academy-api cuando alguien entra
// (`lib/copiar-club.ts`). Aquí no se crea ni se corrige nada.

/** Un club que abre Academy. Lo que se publica y lo que se rinde es de uno. */
export const clubs = aca.table('clubs', {
  /** El id de la organización en el portal. */
  id: uuid('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  logoUrl: text('logo_url'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

/** El papel de una persona en un club. */
export const clubMembers = aca.table(
  'club_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clubId: uuid('club_id')
      .notNull()
      .references(() => clubs.id),
    /** UUID de la persona en el ecosistema. */
    userId: uuid('user_id').notNull(),
    role: rolAcademyEnum('role').notNull(),
    /** Lo único que se decide aquí: no entra a Academy por este club. */
    suspended: boolean('suspended').notNull().default(false),
    /** `false`: ya no está en el club, o ya no tiene papel en Academy. Su
     *  historia se conserva. */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (t) => [uniqueIndex('uq_club_member').on(t.clubId, t.userId)],
);
