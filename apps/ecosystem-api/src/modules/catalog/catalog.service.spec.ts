/**
 * El catálogo contra PostgreSQL de verdad y con las plantillas que siembra la
 * migración: con una sola plantilla de mentira no se veía que las de verdad no
 * se podían relevar. Nunca abre DATABASE_URL ni .localdb.
 */
jest.mock('../../db', () => ({ db: {} }));

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
import {
  baseDePrueba,
  SEMILLAS_DEL_CATALOGO,
  VACIAR,
  type BaseDePrueba,
} from '../../../test/base-de-prueba';
import type { JwtTokenService } from '../auth/jwt.service';
import type { MailerService } from '../auth/mailer.service';
import type { OrgNotificationsService } from '../organizations/org-notifications.service';
import { OrganizationsService } from '../organizations/organizations.service';
import type { UsersService } from '../users/users.service';
import { CatalogService } from './catalog.service';
import { validateList, validateSelection } from './catalog.validation';
import { listaQueRige } from './lista-que-rige';

jest.setTimeout(60000);

const id = (n: number) =>
  `d1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pase = (n: number, is_super_admin = false) => ({
  sub: id(n),
  is_super_admin,
});
const superadmin = pase(1, true),
  manager = pase(2),
  federationAdmin = pase(3),
  leagueTeacher = pase(4),
  outsider = pase(5);
const federation = id(10),
  league = id(11),
  club = id(12),
  otherClub = id(13);

const semilla = (letra: 'a' | 'b', n: number) =>
  `${letra}1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hapkido = semilla('a', 1),
  taekwondo = semilla('a', 2);
const plantillaHapkido = semilla('b', 1),
  plantillaTaekwondo = semilla('b', 2);

const grade = (name = 'Blanco', color = '#f3f1e8') => ({
  name,
  family: 'local',
  number: null,
  color,
  secondaryColor: null,
  pattern: 'solid',
  competitionGroup: null,
});
const create = (
  ownerOrgId: string | null,
  overrides: Record<string, unknown> = {},
) => ({
  artId: taekwondo,
  ownerOrgId,
  name: 'Lista de prueba',
  sourceLabel: 'Federación de prueba',
  sourceUrl: 'https://example.invalid/reglamento',
  sourceEdition: '2026',
  sourceScope: 'Prueba',
  sourceNotes: 'Datos sintéticos',
  isPublished: true,
  grades: [grade(), grade('Amarillo', '#f5d020')],
  ...overrides,
});
type CatalogueList = Awaited<ReturnType<CatalogService['createList']>>;
/** Lo que manda el portal al guardar: los campos que se pueden cambiar. */
const edit = (
  list: CatalogueList,
  overrides: Record<string, unknown> = {},
) => ({
  name: list.name,
  sourceLabel: list.sourceLabel,
  sourceUrl: list.sourceUrl,
  sourceEdition: list.sourceEdition,
  sourceScope: list.sourceScope,
  sourceNotes: list.sourceNotes,
  isPublished: list.isPublished,
  revision: list.revision,
  grades: list.grades.map((g) => ({
    id: g.id,
    name: g.name,
    family: g.family,
    number: g.number,
    color: g.color,
    secondaryColor: g.secondaryColor,
    pattern: g.pattern,
    competitionGroup: g.competitionGroup,
  })),
  ...overrides,
});

describe('Catálogo · permisos, herencia y relevo en PostgreSQL', () => {
  let base: BaseDePrueba;
  let service: CatalogService;

  beforeAll(async () => {
    base = await baseDePrueba();
    // Los servicios usan el `db` del módulo: aquí hereda de la base en memoria.
    Object.setPrototypeOf(db, base.database);
    service = new CatalogService(
      new OrganizationsService(
        {} as UsersService,
        {} as JwtTokenService,
        {} as MailerService,
        {} as OrgNotificationsService,
      ),
    );
  });
  afterAll(async () => {
    await base?.pg.close();
  });

  beforeEach(async () => {
    const { pg, database } = base;
    await pg.exec(VACIAR);
    await database.insert(schema.users).values(
      [superadmin, manager, federationAdmin, leagueTeacher, outsider].map(
        ({ sub, is_super_admin }) => ({
          id: sub,
          email: `${sub}@example.invalid`,
          fullName: 'Persona de prueba',
          isSuperAdmin: is_super_admin,
        }),
      ),
    );
    await database.insert(schema.organizations).values([
      { id: federation, name: 'Federación de prueba', type: 'FEDERATION' },
      {
        id: league,
        name: 'Liga de prueba',
        type: 'LEAGUE',
        parentId: federation,
      },
      { id: club, name: 'Club de prueba', type: 'CLUB', parentId: league },
      { id: otherClub, name: 'Otro club', type: 'CLUB' },
    ]);
    await database.insert(schema.orgMembers).values([
      { userId: manager.sub, orgId: club, role: 'admin' },
      { userId: federationAdmin.sub, orgId: federation, role: 'admin' },
      { userId: leagueTeacher.sub, orgId: league, role: 'maestro' },
      { userId: outsider.sub, orgId: otherClub, role: 'owner' },
    ]);
    await pg.exec(SEMILLAS_DEL_CATALOGO);
  });

  const template = async (listId = plantillaTaekwondo) =>
    (await service.adminCatalog(superadmin)).lists.find(
      (list) => list.id === listId,
    )!;
  const enUso = async (orgId: string, artId = taekwondo) =>
    (await service.organizationCatalog(superadmin, orgId)).selections.find(
      (selection) => selection.artId === artId,
    )!.resolvedListId;

  it('manda quien ya gestiona la organización; en las plantillas, solo el super admin', async () => {
    await expect(service.adminCatalog(manager)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.setDefaultList(federationAdmin, taekwondo, {
        gradeListId: plantillaTaekwondo,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.createList(federationAdmin, create(null)),
    ).rejects.toBeInstanceOf(ForbiddenException);

    for (const [quien, orgId] of [
      [manager, club],
      [leagueTeacher, league],
      [federationAdmin, club],
      [superadmin, otherClub],
    ] as const) {
      await expect(
        service.organizationCatalog(quien, orgId),
      ).resolves.toHaveProperty('lists');
    }
    for (const [quien, orgId] of [
      [manager, otherClub],
      [manager, league],
      [leagueTeacher, club],
    ] as const) {
      await expect(
        service.organizationCatalog(quien, orgId),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.createList(quien, create(orgId)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }

    await base.database
      .delete(schema.orgMembers)
      .where(eq(schema.orgMembers.userId, manager.sub));
    await expect(
      service.createList(manager, create(club)),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('una organización que no existe da 404 al super admin, y no un fallo de la base', async () => {
    await expect(
      service.createList(superadmin, create(id(99))),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.setOrganizationArt(superadmin, id(99), taekwondo, {
        selectionMode: 'none',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('dos organizaciones afiliadas en círculo no dejan a nadie sin catálogo', async () => {
    await base.database
      .update(schema.organizations)
      .set({ parentId: club })
      .where(eq(schema.organizations.id, federation));
    await expect(
      service.organizationCatalog(manager, club),
    ).resolves.toHaveProperty('lists');
  });

  it('los borradores solo los ve su dueño, y la portada solo las artes activas', async () => {
    const ownDraft = await service.createList(
      manager,
      create(club, { isPublished: false }),
    );
    const templateDraft = await service.createList(
      superadmin,
      create(null, { isPublished: false }),
    );
    const fedDraft = await service.createList(
      federationAdmin,
      create(federation, { isPublished: false }),
    );
    const fedPublished = await service.createList(
      federationAdmin,
      create(federation),
    );
    const foreign = await service.createList(outsider, create(otherClub));
    const visible = (
      await service.organizationCatalog(manager, club)
    ).lists.map((list) => list.id);
    expect(visible).toEqual(
      expect.arrayContaining([
        plantillaTaekwondo,
        ownDraft.id,
        fedPublished.id,
      ]),
    );
    for (const oculta of [templateDraft, fedDraft, foreign])
      expect(visible).not.toContain(oculta.id);

    await expect(
      service.copyList(manager, {
        sourceListId: foreign.id,
        ownerOrgId: club,
        name: 'Copia',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.updateList(manager, foreign.id, edit(foreign)),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await base.database
      .update(schema.martialArts)
      .set({ isActive: false })
      .where(eq(schema.martialArts.id, taekwondo));
    expect((await service.publicArts()).map((art) => art.slug)).toEqual([
      'hapkido',
      'kickboxing',
      'karate',
      'judo',
    ]);
    expect(
      (await service.organizationCatalog(manager, club)).lists.some(
        (list) => list.artId === taekwondo,
      ),
    ).toBe(false);
  });

  it('una copia es un borrador aparte, con su procedencia', async () => {
    const original = await template();
    const copied = await service.copyList(manager, {
      sourceListId: original.id,
      ownerOrgId: club,
      name: 'Mi copia',
    });
    expect(copied).toMatchObject({
      ownerOrgId: club,
      sourceListId: original.id,
      isPublished: false,
      revision: 1,
      sourceUrl: original.sourceUrl,
    });
    expect(copied.grades.map((g) => g.name)).toEqual(
      original.grades.map((g) => g.name),
    );
    expect(
      copied.grades.some((g) => original.grades.some((o) => o.id === g.id)),
    ).toBe(false);

    await service.updateList(
      manager,
      copied.id,
      edit(copied, {
        grades: [{ ...edit(copied).grades[0], name: 'Blanco del club' }],
      }),
    );
    expect(await template()).toEqual(original);
    await service.updateList(
      superadmin,
      original.id,
      edit(original, { name: 'Nueva referencia' }),
    );
    const currentCopy = (
      await service.organizationCatalog(manager, club)
    ).lists.find((list) => list.id === copied.id)!;
    expect(currentCopy.name).toBe('Mi copia');
    expect(currentCopy.grades.map((g) => g.name)).toEqual(['Blanco del club']);
  });

  it('el puesto de cada grado sale de su sitio en la lista, empezando por el 1', async () => {
    const original = await service.createList(manager, create(club));
    expect(original.grades.map((g) => [g.name, g.sortOrder])).toEqual([
      ['Blanco', 1],
      ['Amarillo', 2],
    ]);
    const [blanco, amarillo] = edit(original).grades;
    const changed = await service.updateList(
      manager,
      original.id,
      edit(original, { grades: [amarillo, grade('Naranja'), blanco] }),
    );
    expect(changed.grades.map((g) => [g.name, g.sortOrder])).toEqual([
      ['Amarillo', 1],
      ['Naranja', 2],
      ['Blanco', 3],
    ]);
    expect([changed.grades[0].id, changed.grades[2].id]).toEqual([
      amarillo.id,
      blanco.id,
    ]);
    // Guardar una plantilla sin tocarla tampoco le corre los puestos.
    const plantilla = await template();
    const igual = await service.updateList(
      superadmin,
      plantilla.id,
      edit(plantilla),
    );
    expect(igual.grades).toEqual(plantilla.grades);
  });

  it('retirar un grado lo apaga y no lo borra; el de otra lista no se admite', async () => {
    const original = await service.createList(manager, create(club));
    const changed = await service.updateList(
      manager,
      original.id,
      edit(original, {
        grades: [{ ...edit(original).grades[0], name: 'Inicio' }],
      }),
    );
    expect(changed.grades).toMatchObject([
      { id: original.grades[0].id, name: 'Inicio' },
    ]);
    const [retirado] = await base.database
      .select()
      .from(schema.grades)
      .where(eq(schema.grades.id, original.grades[1].id));
    expect(retirado).toMatchObject({ isActive: false, name: 'Amarillo' });

    await expect(
      service.updateList(
        manager,
        original.id,
        edit(changed, { grades: [edit(await template()).grades[0]] }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(
      (await service.organizationCatalog(manager, club)).lists.find(
        (list) => list.id === original.id,
      ),
    ).toEqual(changed);
  });

  it('dos que guardan a la vez no se pisan: al segundo se le dice que recargue', async () => {
    const original = await service.createList(manager, create(club));
    const writes = await Promise.allSettled(
      ['Cambio A', 'Cambio B'].map((name) =>
        service.updateList(manager, original.id, edit(original, { name })),
      ),
    );
    expect(writes.map((result) => result.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const failed = writes.find(
      (result) => result.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(ConflictException);
  });

  it('el club usa lo que publique la organización más cercana, y manda lo que elija él', async () => {
    expect(await enUso(club)).toBe(plantillaTaekwondo);
    const fed = await service.createList(federationAdmin, create(federation));
    expect(await enUso(club)).toBe(fed.id);
    const nearer = await service.createList(leagueTeacher, create(league));
    expect(await enUso(club)).toBe(nearer.id);
    await service.setOrganizationArt(leagueTeacher, league, taekwondo, {
      selectionMode: 'none',
    });
    expect(await enUso(club)).toBeNull();

    const own = await service.createList(manager, create(club));
    expect(await enUso(club)).toBe(own.id);
    expect(await enUso(league)).toBeNull();
    await expect(
      service.setOrganizationArt(manager, club, taekwondo, {
        selectionMode: 'inherit',
      }),
    ).resolves.toEqual({
      artId: taekwondo,
      selectionMode: 'inherit',
      resolvedListId: null,
      inheritedListId: null,
    });
    await expect(
      service.setOrganizationArt(manager, club, taekwondo, {
        selectionMode: 'list',
        gradeListId: own.id,
      }),
    ).resolves.toMatchObject({ selectionMode: 'list', resolvedListId: own.id });
  });

  it('enseñar un arte es haberlo elegido, y se puede dejar de enseñar', async () => {
    const eleccion = async (artId: string) =>
      (await service.organizationCatalog(manager, club)).selections.find(
        (s) => s.artId === artId,
      )!.selectionMode;
    // Los clubes de antes enseñan hapkido; las federaciones no han dicho nada.
    expect(await eleccion(hapkido)).toBe('inherit');
    expect(await eleccion(taekwondo)).toBeNull();

    await service.setOrganizationArt(manager, club, taekwondo, {
      selectionMode: 'none',
    });
    expect(await eleccion(taekwondo)).toBe('none');
    await expect(
      service.removeOrganizationArt(manager, club, taekwondo),
    ).resolves.toMatchObject({
      selectionMode: null,
      inheritedListId: plantillaTaekwondo,
    });
    expect(await eleccion(taekwondo)).toBeNull();
    await expect(
      service.removeOrganizationArt(outsider, club, hapkido),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(await eleccion(hapkido)).toBe('inherit');
  });

  it('un club de los que ya había sigue con su hapkido, y con el de su federación cuando lo publique', async () => {
    const [fila] = await base.database
      .select()
      .from(schema.organizationArts)
      .where(
        and(
          eq(schema.organizationArts.orgId, club),
          eq(schema.organizationArts.artId, hapkido),
        ),
      );
    expect(fila).toMatchObject({ selectionMode: 'inherit', gradeListId: null });
    expect(await enUso(club, hapkido)).toBe(plantillaHapkido);
    const suya = await service.createList(
      federationAdmin,
      create(federation, { artId: hapkido }),
    );
    expect(await enUso(club, hapkido)).toBe(suya.id);
    expect(await enUso(otherClub, hapkido)).toBe(plantillaHapkido);
  });

  it('al cambiar de federación, la lista de la anterior deja de contar', async () => {
    const fed = await service.createList(federationAdmin, create(federation));
    await service.setOrganizationArt(manager, club, taekwondo, {
      selectionMode: 'list',
      gradeListId: fed.id,
    });
    expect(await enUso(club)).toBe(fed.id);
    await base.database
      .update(schema.organizations)
      .set({ parentId: null })
      .where(eq(schema.organizations.id, club));
    expect(await enUso(club)).toBe(plantillaTaekwondo);
  });

  it('publicar una lista la pone en uso; corregir otra que ya estaba, no', async () => {
    const first = await service.createList(federationAdmin, create(federation));
    const second = await service.createList(
      federationAdmin,
      create(federation),
    );
    await service.updateList(
      federationAdmin,
      first.id,
      edit(first, { name: 'A corregida' }),
    );
    expect(await enUso(club)).toBe(second.id);
    const draft = await service.createList(
      federationAdmin,
      create(federation, { isPublished: false }),
    );
    expect(await enUso(club)).toBe(second.id);
    await service.updateList(
      federationAdmin,
      draft.id,
      edit(draft, { isPublished: true }),
    );
    expect(await enUso(club)).toBe(draft.id);
  });

  it('una plantilla se releva por otra, y entonces la anterior se puede retirar', async () => {
    const vieja = await template(plantillaHapkido);
    const retirar = () =>
      service.updateList(
        superadmin,
        vieja.id,
        edit(vieja, { isPublished: false }),
      );
    const nueva = await service.createList(
      superadmin,
      create(null, { artId: hapkido }),
    );
    // Publicar una plantilla no se la cambia a nadie: se elige aparte.
    expect(await enUso(club, hapkido)).toBe(vieja.id);
    await expect(retirar()).rejects.toThrow(/Pon otra en uso/);

    await expect(
      service.setDefaultList(superadmin, hapkido, { gradeListId: nueva.id }),
    ).resolves.toEqual({ artId: hapkido, resolvedListId: nueva.id });
    expect(await enUso(club, hapkido)).toBe(nueva.id);
    await expect(retirar()).resolves.toMatchObject({ isPublished: false });
  });

  it('no se retira una lista que alguien eligió, y se dice quién', async () => {
    const vieja = await template();
    await service.setOrganizationArt(federationAdmin, federation, taekwondo, {
      selectionMode: 'list',
      gradeListId: vieja.id,
    });
    const nueva = await service.createList(superadmin, create(null));
    await service.setDefaultList(superadmin, taekwondo, {
      gradeListId: nueva.id,
    });
    const retirar = () =>
      service.updateList(
        superadmin,
        vieja.id,
        edit(vieja, { isPublished: false }),
      );
    await expect(retirar()).rejects.toBeInstanceOf(BadRequestException);
    await expect(retirar()).rejects.toThrow(/Federación de prueba/);
    await service.setOrganizationArt(federationAdmin, federation, taekwondo, {
      selectionMode: 'inherit',
    });
    await expect(retirar()).resolves.toMatchObject({ isPublished: false });
  });

  it('solo se elige una lista publicada, a la vista y del mismo arte', async () => {
    const draft = await service.createList(
      manager,
      create(club, { isPublished: false }),
    );
    const foreign = await service.createList(outsider, create(otherClub));
    for (const gradeListId of [
      draft.id,
      foreign.id,
      plantillaHapkido,
      id(99),
    ]) {
      await expect(
        service.setOrganizationArt(manager, club, taekwondo, {
          selectionMode: 'list',
          gradeListId,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    const templateDraft = await service.createList(
      superadmin,
      create(null, { isPublished: false }),
    );
    for (const gradeListId of [
      templateDraft.id,
      foreign.id,
      plantillaHapkido,
      id(99),
    ]) {
      await expect(
        service.setDefaultList(superadmin, taekwondo, { gradeListId }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('los grupos de competencia son solo de hapkido', async () => {
    const grades = [{ ...grade(), competitionGroup: 'BLANCO' }];
    await expect(
      service.createList(manager, create(club, { grades })),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createList(manager, create(club, { artId: hapkido, grades })),
    ).resolves.toHaveProperty('id');
  });
});

describe('La lista que rige', () => {
  const eleccion = (
    orgId: string,
    selectionMode: string,
    gradeListId: string | null = null,
    ownerOrgId: string | null = null,
  ) => ({ orgId, selectionMode, gradeListId, ownerOrgId });
  const cadena = ['club', 'liga', 'federacion'];

  it.each([
    ['nadie eligió', [], 'plantilla'],
    ['hereda a propósito', [eleccion('club', 'inherit')], 'plantilla'],
    [
      'la más cercana gana',
      [
        eleccion('federacion', 'list', 'fed', 'federacion'),
        eleccion('liga', 'list', 'liga', 'liga'),
      ],
      'liga',
    ],
    [
      'elegir una de DINAMYT también es elegir',
      [
        eleccion('club', 'list', 'otra', null),
        eleccion('liga', 'list', 'liga', 'liga'),
      ],
      'otra',
    ],
    [
      'sin cinturones se hereda',
      [
        eleccion('liga', 'none'),
        eleccion('federacion', 'list', 'fed', 'federacion'),
      ],
      null,
    ],
    [
      'la de una federación ajena se salta',
      [
        eleccion('club', 'list', 'vieja', 'otra-federacion'),
        eleccion('liga', 'list', 'liga', 'liga'),
      ],
      'liga',
    ],
    [
      'la de abajo no manda arriba',
      [eleccion('liga', 'list', 'del-club', 'club')],
      'plantilla',
    ],
  ])('%s', (_caso, elecciones, esperada) => {
    expect(listaQueRige(cadena, elecciones, 'plantilla')).toBe(esperada);
  });
});

describe('Catálogo · entradas estrictas', () => {
  it.each([
    { grades: [grade(), grade(' blanco ')] },
    { grades: [{ ...grade(), sortOrder: 1 }] },
    { grades: [grade('x'.repeat(51))] },
    { grades: [{ ...grade(), family: 'inventado' }] },
    { grades: [{ ...grade(), number: -1 }] },
    { grades: [grade('Blanco', 'white')] },
    { grades: [grade('Blanco', '#fff')] },
    { grades: [grade('Blanco', 'url(https://example.invalid)')] },
    { grades: [{ ...grade(), pattern: 'stripe' }] },
    { grades: [{ ...grade(), secondaryColor: '#e8002a' }] },
    { grades: [{ ...grade(), isActive: false }] },
    { grades: [] },
    { sourceUrl: 'javascript:alert(1)' },
    { sourceUrl: 'https://usuario:clave@example.invalid' },
    { sourceListId: id(100) },
    { ownerOrgId: 'no-es-uuid' },
    { isPublished: 'true' },
  ])('rechaza datos ambiguos o fuera del contrato: %j', (overrides) => {
    expect(() => validateList(create(club, overrides), 'create')).toThrow(
      BadRequestException,
    );
  });

  it('guarda los colores en minúscula, como los pide la base', () => {
    const { grades } = validateList(
      create(club, { grades: [grade('Azul', '#2266FF')] }),
      'create',
    );
    expect(grades[0].color).toBe('#2266ff');
  });

  it('no admite mover arte ni dueño al editar, ni una lista en none o inherit', () => {
    expect(() =>
      validateList({ ...create(club), revision: 1 }, 'update'),
    ).toThrow(BadRequestException);
    for (const selectionMode of ['none', 'inherit']) {
      expect(() =>
        validateSelection({ selectionMode, gradeListId: id(1) }),
      ).toThrow(BadRequestException);
    }
  });
});
