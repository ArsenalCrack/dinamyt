import type { AcademyRole } from './enums';

/** Con ella dice la web de Academy a su API qué club tiene abierto. Sin ella, el
 *  primero que se le abra a esa persona. */
export const CABECERA_CLUB = 'x-dinamyt-club';

/** Por qué Academy no se abre. La web tiene una pantalla para cada uno. */
export const MOTIVOS_DE_CIERRE = [
  'SIN_PLAN',
  'SIN_CLUB',
  'SIN_CLUBES',
  'CLUB_AJENO',
  'SUSPENDIDO',
] as const;
export type MotivoDeCierre = (typeof MOTIVOS_DE_CIERRE)[number];

/**
 * Lo que Academy pide al ecosystem de un club: `GET /academy/clubs/:id`.
 *
 * Se pide con el pase de la persona, así que cada quien recibe lo que puede
 * ver: el maestro y quien administra, a toda la gente del club; el alumno, solo
 * a sí mismo.
 */
export interface ClubParaAcademy {
  club: { id: string; name: string; logoUrl: string | null };
  /** El papel de quien pregunta, hoy. */
  role: AcademyRole;
  /** Si puede dar cinturones. En el portal los da quien gestiona el club. */
  canPromote: boolean;
  /** Las artes que enseña el club. */
  arts: ArteParaAcademy[];
  /** Solo quien tiene un papel en Academy. */
  people: PersonaParaAcademy[];
  /** `true` si `people` es todo el club: quien no esté, ya no está. */
  everyone: boolean;
}

export interface ArteParaAcademy {
  slug: string;
  name: string;
  /** La lista en uso. `null`: el club enseña este arte sin cinturones. */
  list: { id: string; name: string; grades: GradoParaAcademy[] } | null;
}

export interface GradoParaAcademy {
  id: string;
  name: string;
  sortOrder: number;
  color: string;
  secondaryColor: string | null;
  pattern: string;
}

export interface PersonaParaAcademy {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  role: AcademyRole;
  /** Uno por arte que entrena. Sin `name`: todavía no tiene cinturón. */
  belts: { art: string; gradeId: string | null; name: string | null }[];
}
