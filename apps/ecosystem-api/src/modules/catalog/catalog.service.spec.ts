// Base transitoria con las migraciones reales; nunca abre DATABASE_URL ni .localdb.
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
import { baseDePrueba, type BaseDePrueba } from '../../../test/base-de-prueba';
import type { JwtPayload } from '../auth/jwt.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { validateList, validateSelection } from './catalog.validation';

jest.setTimeout(60000);

const id = (n: number) =>
  `d1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const superadmin = id(1),
  manager = id(2),
  federationAdmin = id(3),
  leagueTeacher = id(4),
  outsider = id(5);
const federation = id(10),
  league = id(11),
  club = id(12),
  otherClub = id(13);
const taekwondo = id(20),
  hapkido = id(21);

const grade = (sortOrder = 1, name = 'Blanco') => ({
  sortOrder,
  name,
  family: 'local',
  number: null,
  color: 'white',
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
  grades: [grade(), { ...grade(2, 'Amarillo'), color: 'yellow' }],
  ...overrides,
});
type CatalogueList = Awaited<ReturnType<CatalogService['createList']>>;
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
  grades: list.grades.map(
    ({
      id: gradeId,
      sortOrder,
      name,
      family,
      number,
      color,
      secondaryColor,
      pattern,
      competitionGroup,
    }) => ({
      id: gradeId,
      sortOrder,
      name,
      family,
      number,
      color,
      secondaryColor,
      pattern,
      competitionGroup,
    }),
  ),
  ...overrides,
});

describe('Catálogo · permisos, herencia e historial en PostgreSQL', () => {
  let pg: BaseDePrueba['pg'];
  let database: BaseDePrueba['database'];
  let service: CatalogService;
  let template: CatalogueList;

  beforeAll(async () => {
    ({ pg, database } = await baseDePrueba());
    service = new CatalogService(database as unknown as typeof db);
  });
  afterAll(async () => {
    if (pg) await pg.close();
  });

  beforeEach(async () => {
    await pg.exec(
      'TRUNCATE ecosystem.users, ecosystem.organizations, ecosystem.martial_arts CASCADE',
    );
    await database.insert(schema.users).values([
      {
        id: superadmin,
        email: 'admin@example.invalid',
        fullName: 'Admin',
        isSuperAdmin: true,
      },
      { id: manager, email: 'club@example.invalid', fullName: 'Gestor' },
      {
        id: federationAdmin,
        email: 'fed@example.invalid',
        fullName: 'Federación',
      },
      {
        id: leagueTeacher,
        email: 'liga@example.invalid',
        fullName: 'Maestro liga',
      },
      { id: outsider, email: 'otro@example.invalid', fullName: 'Otro' },
    ]);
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
      { userId: manager, orgId: club, role: 'admin' },
      { userId: federationAdmin, orgId: federation, role: 'admin' },
      { userId: leagueTeacher, orgId: league, role: 'maestro' },
      { userId: outsider, orgId: otherClub, role: 'owner' },
    ]);
    await database.insert(schema.martialArts).values([
      { id: taekwondo, slug: 'taekwondo', name: 'Taekwondo', sortOrder: 1 },
      {
        id: hapkido,
        slug: 'hapkido',
        name: 'Hapkido',
        sortOrder: 2,
        competitionEnabled: true,
      },
    ]);
    template = await service.createList(superadmin, create(null));
  });

  it('revalida membresías y privilegio superadmin; las afirmaciones antiguas del JWT no conceden permisos', async () => {
    const controller = new CatalogController(service);
    await expect(
      controller.adminCatalog({
        sub: manager,
        is_super_admin: true,
      } as JwtPayload),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.organizationCatalog(manager, otherClub),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.organizationCatalog(manager, club),
    ).resolves.toHaveProperty('arts');
    await database
      .delete(schema.orgMembers)
      .where(
        and(
          eq(schema.orgMembers.userId, manager),
          eq(schema.orgMembers.orgId, club),
        ),
      );
    await expect(
      service.createList(manager, create(club)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await database
      .update(schema.users)
      .set({ isSuperAdmin: false })
      .where(eq(schema.users.id, superadmin));
    await expect(
      controller.adminCatalog({
        sub: superadmin,
        is_super_admin: true,
      } as JwtPayload),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('solo el administrador de una federación o liga activa hereda gestión; corta cuentas inactivas y ciclos', async () => {
    await expect(
      service.organizationCatalog(federationAdmin, club),
    ).resolves.toHaveProperty('lists');
    await expect(
      service.organizationCatalog(leagueTeacher, club),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await database
      .update(schema.organizations)
      .set({ isActive: false })
      .where(eq(schema.organizations.id, league));
    await expect(
      service.organizationCatalog(federationAdmin, club),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await database
      .update(schema.organizations)
      .set({ isActive: true })
      .where(eq(schema.organizations.id, league));
    await database
      .update(schema.users)
      .set({ isActive: false })
      .where(eq(schema.users.id, superadmin));
    await expect(service.adminCatalog(superadmin)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await database
      .update(schema.organizations)
      .set({ parentId: club })
      .where(eq(schema.organizations.id, federation));
    await expect(
      service.organizationCatalog(manager, club),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('el público solo ve plantillas publicadas de artes activas; no filtra borradores de otros propietarios', async () => {
    const templateDraft = await service.createList(
      superadmin,
      create(null, { isPublished: false }),
    );
    const ownDraft = await service.createList(
      manager,
      create(club, { isPublished: false }),
    );
    const fedDraft = await service.createList(
      federationAdmin,
      create(federation, { isPublished: false }),
    );
    const fedPublished = await service.createList(
      federationAdmin,
      create(federation),
    );
    const foreign = await service.createList(
      outsider,
      create(otherClub, { isPublished: false }),
    );
    const publicCatalog = await service.publicCatalog();
    expect(publicCatalog.lists.map((list) => list.id)).toEqual([template.id]);
    expect(
      (await service.adminCatalog(superadmin)).lists.map((list) => list.id),
    ).toContain(templateDraft.id);
    const visible = (
      await service.organizationCatalog(manager, club)
    ).lists.map((list) => list.id);
    expect(visible).toEqual(
      expect.arrayContaining([template.id, ownDraft.id, fedPublished.id]),
    );
    expect(visible).not.toEqual(expect.arrayContaining([fedDraft.id]));
    expect(visible).not.toEqual(expect.arrayContaining([foreign.id]));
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
    await expect(
      service.copyList(manager, {
        sourceListId: template.id,
        ownerOrgId: otherClub,
        name: 'Copia',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await database
      .update(schema.martialArts)
      .set({ isActive: false })
      .where(eq(schema.martialArts.id, taekwondo));
    expect((await service.publicCatalog()).lists).toHaveLength(0);
    expect((await service.publicArts()).map((art) => art.slug)).toEqual([
      'hapkido',
    ]);
  });

  it('copiar crea un borrador independiente con procedencia y nuevos identificadores', async () => {
    const copied = await service.copyList(manager, {
      sourceListId: template.id,
      ownerOrgId: club,
      name: 'Mi copia',
    });
    expect(copied).toMatchObject({
      ownerOrgId: club,
      sourceListId: template.id,
      isPublished: false,
      revision: 1,
      sourceUrl: template.sourceUrl,
    });
    expect(
      copied.grades
        .map((g) => g.id)
        .some((gradeId) => template.grades.some((g) => g.id === gradeId)),
    ).toBe(false);
    await service.updateList(
      manager,
      copied.id,
      edit(copied, {
        grades: [{ ...edit(copied).grades[0], name: 'Blanco del club' }],
      }),
    );
    expect((await service.publicCatalog()).lists[0].grades).toEqual(
      template.grades,
    );
    const sourceEdited = await service.updateList(
      superadmin,
      template.id,
      edit(template, { name: 'Nueva referencia' }),
    );
    expect(sourceEdited.revision).toBe(2);
    const currentCopy = (
      await service.organizationCatalog(manager, club)
    ).lists.find((list) => list.id === copied.id)!;
    expect(currentCopy.name).toBe('Mi copia');
    expect(currentCopy.grades.map((g) => g.name)).toEqual(['Blanco del club']);
  });

  it('renombrar, reordenar y retirar conserva IDs concedidos, textos, fechas y orden histórico', async () => {
    const original = await service.createList(manager, create(club));
    await database.insert(schema.userDisciplines).values({
      userId: manager,
      discipline: 'taekwondo',
      artId: taekwondo,
      gradeId: original.grades[1].id,
      currentGrade: 'Amarillo',
      currentGradeOrder: 2,
      since: '2018-01-02',
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: new Date('2020-02-01T00:00:00Z'),
    });
    const before = await database.select().from(schema.userDisciplines);
    const changed = await service.updateList(
      manager,
      original.id,
      edit(original, {
        grades: [{ ...edit(original).grades[0], name: 'Inicio', sortOrder: 7 }],
      }),
    );
    expect(changed.grades).toHaveLength(1);
    expect(changed.grades[0]).toMatchObject({
      id: original.grades[0].id,
      name: 'Inicio',
      sortOrder: 7,
    });
    const all = await database
      .select()
      .from(schema.grades)
      .where(eq(schema.grades.listId, original.id));
    expect(all.find((g) => g.id === original.grades[1].id)).toMatchObject({
      isActive: false,
      name: 'Amarillo',
    });
    expect(await database.select().from(schema.userDisciplines)).toEqual(
      before,
    );
  });

  it('una revisión vencida o un ID de otra lista no modifica nada; las escrituras concurrentes no se pisan', async () => {
    const original = await service.createList(manager, create(club));
    await expect(
      service.updateList(
        manager,
        original.id,
        edit(original, { grades: [{ ...edit(template).grades[0] }] }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(
      (await service.organizationCatalog(manager, club)).lists.find(
        (l) => l.id === original.id,
      ),
    ).toEqual(original);
    const writes = await Promise.allSettled([
      service.updateList(
        manager,
        original.id,
        edit(original, { name: 'Cambio A' }),
      ),
      service.updateList(
        manager,
        original.id,
        edit(original, { name: 'Cambio B' }),
      ),
    ]);
    expect(
      writes.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const failed = writes.find(
      (result) => result.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(ConflictException);
    await expect(
      service.updateList(manager, original.id, edit(original)),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('la liga más cercana rige la herencia, none la detiene y una selección propia prevalece', async () => {
    const fed = await service.createList(federationAdmin, create(federation));
    expect(
      (await service.organizationCatalog(manager, club)).selections[0],
    ).toMatchObject({
      resolvedListId: fed.id,
      ownerOrgId: federation,
      inherited: true,
    });
    const nearer = await service.createList(leagueTeacher, create(league));
    expect(
      (await service.organizationCatalog(manager, club)).selections[0],
    ).toMatchObject({ resolvedListId: nearer.id, ownerOrgId: league });
    await service.setOrganizationArt(leagueTeacher, league, taekwondo, {
      selectionMode: 'none',
    });
    expect(
      (await service.organizationCatalog(manager, club)).selections[0],
    ).toMatchObject({
      resolvedListId: null,
      source: 'none',
      ownerOrgId: league,
      inherited: true,
    });
    const own = await service.createList(manager, create(club));
    expect(
      await service.setOrganizationArt(manager, club, taekwondo, {
        selectionMode: 'list',
        gradeListId: own.id,
      }),
    ).toMatchObject({
      resolvedListId: own.id,
      source: 'own',
      inherited: false,
    });
    expect(
      await service.setOrganizationArt(manager, club, taekwondo, {
        selectionMode: 'none',
      }),
    ).toMatchObject({ resolvedListId: null, source: 'none', inherited: false });
  });

  it('editar una lista federal publicada no sustituye otra selección vigente; publicar sí la selecciona', async () => {
    const first = await service.createList(
      federationAdmin,
      create(federation, { name: 'A' }),
    );
    const second = await service.createList(
      federationAdmin,
      create(federation, { name: 'B' }),
    );
    await service.updateList(
      federationAdmin,
      first.id,
      edit(first, { name: 'A corregida' }),
    );
    expect(
      (await service.organizationCatalog(manager, club)).selections[0]
        .resolvedListId,
    ).toBe(second.id);
    const draft = await service.createList(
      federationAdmin,
      create(federation, { isPublished: false }),
    );
    expect(
      (await service.organizationCatalog(manager, club)).selections[0]
        .resolvedListId,
    ).toBe(second.id);
    await service.updateList(
      federationAdmin,
      draft.id,
      edit(draft, { isPublished: true }),
    );
    expect(
      (await service.organizationCatalog(manager, club)).selections[0]
        .resolvedListId,
    ).toBe(draft.id);
  });

  it('impide despublicar listas seleccionadas y plantillas heredadas sin configuración explícita', async () => {
    await expect(
      service.updateList(
        superadmin,
        template.id,
        edit(template, { isPublished: false }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    const own = await service.createList(manager, create(club));
    await service.setOrganizationArt(manager, club, taekwondo, {
      selectionMode: 'list',
      gradeListId: own.id,
    });
    await expect(
      service.updateList(manager, own.id, edit(own, { isPublished: false })),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.setOrganizationArt(manager, club, taekwondo, {
      selectionMode: 'inherit',
    });
    await expect(
      service.updateList(manager, own.id, edit(own, { isPublished: false })),
    ).resolves.toMatchObject({ isPublished: false });
  });

  it('no acepta borradores, listas ajenas ni listas de otra arte como selección', async () => {
    const draft = await service.createList(
      manager,
      create(club, { isPublished: false }),
    );
    const foreign = await service.createList(outsider, create(otherClub));
    for (const gradeListId of [draft.id, foreign.id]) {
      await expect(
        service.setOrganizationArt(manager, club, taekwondo, {
          selectionMode: 'list',
          gradeListId,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(
      service.setOrganizationArt(manager, club, hapkido, {
        selectionMode: 'list',
        gradeListId: template.id,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createList(
        manager,
        create(club, { grades: [{ ...grade(), competitionGroup: 'BLANCO' }] }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createList(
        manager,
        create(club, {
          artId: hapkido,
          grades: [{ ...grade(), competitionGroup: 'BLANCO' }],
        }),
      ),
    ).resolves.toHaveProperty('id');
  });
});

describe('Catálogo · entradas estrictas', () => {
  it.each([
    { grades: [grade(), grade(2, ' blanco ')] },
    { grades: [grade(), grade(1, 'Otro')] },
    { grades: [{ ...grade(), name: 'x'.repeat(51) }] },
    { grades: [{ ...grade(), family: 'inventado' }] },
    { grades: [{ ...grade(), number: -1 }] },
    { grades: [{ ...grade(), color: 'url(https://example.invalid)' }] },
    { grades: [{ ...grade(), pattern: 'stripe' }] },
    { grades: [{ ...grade(), secondaryColor: 'red' }] },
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

  it('no admite mover arte/propietario al editar ni conservar listId en none/inherit', () => {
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
