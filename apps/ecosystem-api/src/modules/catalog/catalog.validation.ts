import { BadRequestException } from '@nestjs/common';

export const GRADE_FAMILIES = [
  'local',
  'kup',
  'kyu',
  'gup',
  'poom',
  'dan',
] as const;
export const GRADE_PATTERNS = [
  'solid',
  'stripe',
  'tip',
  'bicolor',
  'bands',
] as const;
export const COMPETITION_GROUPS = [
  'BLANCO',
  'PRINCIPIANTE',
  'INTERMEDIO',
  'AVANZADO',
  'NEGRO',
] as const;
const COLORS = new Set([
  'white',
  'yellow',
  'orange',
  'green',
  'blue',
  'red',
  'brown',
  'black',
  'gray',
  'grey',
  'purple',
  'pink',
  'cyan',
  'gold',
  'violet',
  'navy',
  'teal',
  'maroon',
  'silver',
  'lime',
]);

export interface GradeInput {
  id?: string;
  sortOrder: number;
  name: string;
  family: (typeof GRADE_FAMILIES)[number];
  number: number | null;
  color: string;
  secondaryColor: string | null;
  pattern: (typeof GRADE_PATTERNS)[number];
  competitionGroup: (typeof COMPETITION_GROUPS)[number] | null;
}

export interface ListInput {
  name: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceEdition: string | null;
  sourceScope: string | null;
  sourceNotes: string | null;
  isPublished: boolean;
  grades: GradeInput[];
}

function object(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(
      'Los datos del catálogo deben ser un objeto.',
    );
  }
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !allowed.includes(key))) {
    throw new BadRequestException(
      'Hay campos no admitidos en los datos del catálogo.',
    );
  }
  return row;
}

function text(
  value: unknown,
  label: string,
  max: number,
  required = false,
): string | null {
  if (value === undefined || value === null || value === '') {
    if (!required) return null;
    throw new BadRequestException(`El ${label} es obligatorio.`);
  }
  // Caracteres de control fuera, salvo tabulador y saltos de línea.
  if (typeof value !== 'string' || /[^\P{Cc}\t\n\r]/u.test(value)) {
    throw new BadRequestException(`El ${label} no es válido.`);
  }
  const clean = value.trim();
  if (clean.length > max || (required && !clean)) {
    throw new BadRequestException(
      `El ${label} debe tener entre ${required ? 1 : 0} y ${max} caracteres.`,
    );
  }
  return clean || null;
}

export function catalogUuid(value: unknown, label = 'identificador'): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  ) {
    throw new BadRequestException(`El ${label} no es válido.`);
  }
  return value.toLowerCase();
}

function integer(
  value: unknown,
  label: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new BadRequestException(
      `El ${label} debe ser un entero entre ${min} y ${max}.`,
    );
  }
  return value;
}

function choice<T extends string>(
  value: unknown,
  choices: readonly T[],
  label: string,
): T {
  if (typeof value !== 'string' || !choices.includes(value as T)) {
    throw new BadRequestException(`El ${label} no es válido.`);
  }
  return value as T;
}

function color(value: unknown): string {
  const clean = text(value, 'color', 20, true)!.toLowerCase();
  if (!COLORS.has(clean) && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(clean)) {
    throw new BadRequestException(
      'El color debe ser un nombre admitido o un hexadecimal de tres o seis cifras.',
    );
  }
  return clean;
}

const LIST_FIELDS = [
  'name',
  'sourceLabel',
  'sourceUrl',
  'sourceEdition',
  'sourceScope',
  'sourceNotes',
  'isPublished',
  'grades',
];

/** El arte y el dueño se fijan al crear; al editar solo se admite la revisión. */
export function validateList(
  value: unknown,
  mode: 'create',
): ListInput & { artId: string; ownerOrgId: string | null };
export function validateList(
  value: unknown,
  mode: 'update',
): ListInput & { revision: number };
export function validateList(value: unknown, mode: 'create' | 'update') {
  const row = object(value, [
    ...LIST_FIELDS,
    ...(mode === 'create' ? ['artId', 'ownerOrgId'] : ['revision']),
  ]);
  if (typeof row.isPublished !== 'boolean')
    throw new BadRequestException(
      'Indica si la lista se publica o se guarda como borrador.',
    );
  if (
    !Array.isArray(row.grades) ||
    row.grades.length > 100 ||
    (row.isPublished && row.grades.length === 0)
  ) {
    throw new BadRequestException(
      'Una lista admite hasta 100 grados y necesita al menos uno para publicarse.',
    );
  }
  const ids = new Set<string>();
  const orders = new Set<number>();
  const names = new Set<string>();
  const grades = row.grades.map((value): GradeInput => {
    const grade = object(value, [
      'id',
      'sortOrder',
      'name',
      'family',
      'number',
      'color',
      'secondaryColor',
      'pattern',
      'competitionGroup',
    ]);
    const id =
      grade.id === undefined
        ? undefined
        : catalogUuid(grade.id, 'identificador del grado');
    if (mode === 'create' && id)
      throw new BadRequestException(
        'Los grados nuevos no pueden traer un identificador.',
      );
    if (id && ids.has(id))
      throw new BadRequestException(
        'Un grado no puede aparecer dos veces en la lista.',
      );
    if (id) ids.add(id);
    const sortOrder = integer(grade.sortOrder, 'orden', 0, 10000);
    if (orders.has(sortOrder))
      throw new BadRequestException('Cada grado debe tener un orden distinto.');
    orders.add(sortOrder);
    const name = text(grade.name, 'nombre del grado', 50, true)!;
    const normalizedName = name
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('es');
    if (names.has(normalizedName))
      throw new BadRequestException(
        'Cada grado debe tener un nombre distinto dentro de la lista.',
      );
    names.add(normalizedName);
    const pattern = choice(
      grade.pattern,
      GRADE_PATTERNS,
      'patrón del cinturón',
    );
    const secondaryColor =
      grade.secondaryColor === null ||
      grade.secondaryColor === undefined ||
      grade.secondaryColor === ''
        ? null
        : color(grade.secondaryColor);
    if (
      (pattern === 'solid' && secondaryColor) ||
      (pattern !== 'solid' && !secondaryColor)
    ) {
      throw new BadRequestException(
        'Un cinturón liso lleva un color; los demás patrones necesitan dos.',
      );
    }
    return {
      ...(id ? { id } : {}),
      sortOrder,
      name,
      family: choice(grade.family, GRADE_FAMILIES, 'tipo de grado'),
      number:
        grade.number === null || grade.number === undefined
          ? null
          : integer(grade.number, 'número del grado', 1, 100),
      color: color(grade.color),
      secondaryColor,
      pattern,
      competitionGroup:
        grade.competitionGroup === null || grade.competitionGroup === undefined
          ? null
          : choice(
              grade.competitionGroup,
              COMPETITION_GROUPS,
              'grupo de competencia',
            ),
    };
  });
  const sourceUrl = text(row.sourceUrl, 'enlace de la fuente', 2048);
  if (sourceUrl) {
    let url: URL;
    try {
      url = new URL(sourceUrl);
    } catch {
      throw new BadRequestException(
        'El enlace de la fuente no es una URL válida.',
      );
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      throw new BadRequestException(
        'El enlace de la fuente debe usar HTTP o HTTPS y no contener credenciales.',
      );
    }
  }
  const result = {
    name: text(row.name, 'nombre de la lista', 200, true)!,
    sourceLabel: text(row.sourceLabel, 'nombre de la fuente', 200),
    sourceUrl,
    sourceEdition: text(row.sourceEdition, 'dato de edición', 100),
    sourceScope: text(row.sourceScope, 'ámbito de la fuente', 200),
    sourceNotes: text(row.sourceNotes, 'texto de notas', 4000),
    isPublished: row.isPublished,
    grades,
  };
  return mode === 'create'
    ? {
        ...result,
        artId: catalogUuid(row.artId, 'arte marcial'),
        ownerOrgId:
          row.ownerOrgId === null
            ? null
            : catalogUuid(row.ownerOrgId, 'organización propietaria'),
      }
    : {
        ...result,
        revision: integer(row.revision, 'número de revisión', 1, 2147483646),
      };
}

export function validateCopy(value: unknown) {
  const row = object(value, ['sourceListId', 'ownerOrgId', 'name']);
  return {
    sourceListId: catalogUuid(row.sourceListId, 'lista de origen'),
    ownerOrgId:
      row.ownerOrgId === null
        ? null
        : catalogUuid(row.ownerOrgId, 'organización propietaria'),
    name: text(row.name, 'nombre de la copia', 200, true)!,
  };
}

export function validateSelection(value: unknown) {
  const row = object(value, ['selectionMode', 'gradeListId']);
  const selectionMode = choice(
    row.selectionMode,
    ['inherit', 'list', 'none'] as const,
    'modo de selección',
  );
  const gradeListId =
    row.gradeListId === undefined || row.gradeListId === null
      ? null
      : catalogUuid(row.gradeListId, 'lista de grados');
  if ((selectionMode === 'list') !== Boolean(gradeListId)) {
    throw new BadRequestException(
      'Elige una lista únicamente cuando el modo de selección sea «lista».',
    );
  }
  return { selectionMode, gradeListId };
}
