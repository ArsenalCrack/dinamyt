import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, inArray, isNull, or, type SQL } from 'drizzle-orm';
import { db } from '../../db';
import {
  gradeLists,
  grades,
  martialArts,
  organizationArts,
  organizations,
  orgMembers,
  users,
} from '../../db/schema';
import { MAX_SALTOS_JERARQUIA } from '../../common/jerarquia';
import { esRolGestor } from '../../common/roles';
import { resolveCatalogSelection } from './catalog-resolution';
import {
  catalogUuid,
  validateCopy,
  validateList,
  validateSelection,
  type ListInput,
} from './catalog.validation';

export const CATALOG_DB = 'CATALOG_DB';
type Connection = Pick<typeof db, 'select' | 'insert' | 'update'>;
type Org = Pick<
  typeof organizations.$inferSelect,
  'id' | 'parentId' | 'type' | 'isActive'
>;
type List = typeof gradeLists.$inferSelect;
type ListWithGrades = List & { grades: (typeof grades.$inferSelect)[] };

@Injectable()
export class CatalogService {
  constructor(@Inject(CATALOG_DB) private readonly database: typeof db) {}

  private async actor(connection: Connection, userId: string) {
    const [user] = await connection
      .select({
        id: users.id,
        isActive: users.isActive,
        isSuperAdmin: users.isSuperAdmin,
        borradaEl: users.borradaEl,
      })
      .from(users)
      .where(eq(users.id, catalogUuid(userId)))
      .limit(1);
    if (!user || user.isActive !== true || user.borradaEl) {
      throw new ForbiddenException('Tu cuenta no tiene acceso al catálogo.');
    }
    return user;
  }

  /** Se corta ante padres inactivos; un ciclo o exceso de profundidad nunca da permiso. */
  private async chain(connection: Connection, orgId: string): Promise<Org[]> {
    const result: Org[] = [];
    const seen = new Set<string>();
    let current: string | null = catalogUuid(orgId, 'organización');
    while (current) {
      if (seen.has(current) || result.length > MAX_SALTOS_JERARQUIA) {
        throw new ConflictException(
          'La jerarquía de la organización necesita revisión antes de usar el catálogo.',
        );
      }
      seen.add(current);
      const [org] = await connection
        .select({
          id: organizations.id,
          parentId: organizations.parentId,
          type: organizations.type,
          isActive: organizations.isActive,
        })
        .from(organizations)
        .where(eq(organizations.id, current))
        .limit(1);
      if (!org) {
        if (!result.length)
          throw new NotFoundException('La organización no existe.');
        break;
      }
      if (org.isActive !== true) {
        if (!result.length)
          throw new ForbiddenException('La organización está desactivada.');
        break;
      }
      result.push(org);
      current = org.parentId;
    }
    return result;
  }

  private async manager(connection: Connection, userId: string, orgId: string) {
    const actor = await this.actor(connection, userId);
    const chain = await this.chain(connection, orgId);
    if (actor.isSuperAdmin) return chain;
    const memberships = await connection
      .select({ orgId: orgMembers.orgId, role: orgMembers.role })
      .from(orgMembers)
      .where(
        and(
          eq(orgMembers.userId, actor.id),
          inArray(
            orgMembers.orgId,
            chain.map((org) => org.id),
          ),
        ),
      );
    const direct = memberships.some(
      (member) => member.orgId === orgId && esRolGestor(member.role),
    );
    const ancestors = new Set(
      chain
        .slice(1)
        .filter((org) => ['FEDERATION', 'LEAGUE'].includes(org.type))
        .map((org) => org.id),
    );
    const inherited = memberships.some(
      (member) => ancestors.has(member.orgId) && member.role === 'admin',
    );
    if (!direct && !inherited)
      throw new ForbiddenException('No gestionas esta organización.');
    return chain;
  }

  private async owner(
    connection: Connection,
    userId: string,
    ownerOrgId: string | null,
  ) {
    if (ownerOrgId !== null)
      return this.manager(connection, userId, ownerOrgId);
    const actor = await this.actor(connection, userId);
    if (!actor.isSuperAdmin)
      throw new ForbiddenException(
        'Solo el superadministrador puede mantener las plantillas de DINAMYT.',
      );
    return [] as Org[];
  }

  private async activeArt(connection: Connection, id: string) {
    const [art] = await connection
      .select()
      .from(martialArts)
      .where(eq(martialArts.id, id))
      .limit(1);
    if (!art || !art.isActive)
      throw new BadRequestException(
        'El arte marcial no existe o está desactivado.',
      );
    return art;
  }

  private async loadLists(
    connection: Connection,
    filter?: SQL,
  ): Promise<ListWithGrades[]> {
    const lists = await connection
      .select()
      .from(gradeLists)
      .where(filter)
      .orderBy(asc(gradeLists.createdAt), asc(gradeLists.id));
    if (!lists.length) return [];
    const rows = await connection
      .select()
      .from(grades)
      .where(
        and(
          inArray(
            grades.listId,
            lists.map((list) => list.id),
          ),
          eq(grades.isActive, true),
        ),
      )
      .orderBy(asc(grades.sortOrder), asc(grades.id));
    return lists.map((list) => ({
      ...list,
      grades: rows.filter((grade) => grade.listId === list.id),
    }));
  }

  private visibleFilter(chain: readonly Org[]) {
    const ancestors = chain
      .slice(1)
      .filter((org) => ['FEDERATION', 'LEAGUE'].includes(org.type))
      .map((org) => org.id);
    return or(
      and(isNull(gradeLists.ownerOrgId), eq(gradeLists.isPublished, true)),
      eq(gradeLists.ownerOrgId, chain[0].id),
      ancestors.length
        ? and(
            inArray(gradeLists.ownerOrgId, ancestors),
            eq(gradeLists.isPublished, true),
          )
        : undefined,
    );
  }

  publicArts() {
    return this.database
      .select()
      .from(martialArts)
      .where(eq(martialArts.isActive, true))
      .orderBy(asc(martialArts.sortOrder), asc(martialArts.id));
  }

  async publicCatalog() {
    const arts = await this.publicArts();
    const lists = arts.length
      ? await this.loadLists(
          this.database,
          and(
            inArray(
              gradeLists.artId,
              arts.map((art) => art.id),
            ),
            isNull(gradeLists.ownerOrgId),
            eq(gradeLists.isPublished, true),
          ),
        )
      : [];
    return { arts, lists };
  }

  async adminCatalog(userId: string) {
    await this.owner(this.database, userId, null);
    const arts = await this.database
      .select()
      .from(martialArts)
      .orderBy(asc(martialArts.sortOrder), asc(martialArts.id));
    return {
      arts,
      lists: await this.loadLists(this.database, isNull(gradeLists.ownerOrgId)),
    };
  }

  async organizationCatalog(userId: string, rawOrgId: string) {
    const orgId = catalogUuid(rawOrgId, 'organización');
    const chain = await this.manager(this.database, userId, orgId);
    const arts = await this.publicArts();
    const lists = arts.length
      ? await this.loadLists(
          this.database,
          and(
            this.visibleFilter(chain),
            inArray(
              gradeLists.artId,
              arts.map((art) => art.id),
            ),
          ),
        )
      : [];
    const selections = await this.database
      .select()
      .from(organizationArts)
      .where(
        inArray(
          organizationArts.orgId,
          chain.map((org) => org.id),
        ),
      );
    return {
      arts,
      lists,
      selections: arts.map((art) =>
        resolveCatalogSelection(
          art.id,
          chain.map((org) => org.id),
          selections,
          lists,
        ),
      ),
    };
  }

  private checkCompetitionGroups(art: { slug: string }, input: ListInput) {
    if (
      art.slug !== 'hapkido' &&
      input.grades.some((grade) => grade.competitionGroup !== null)
    ) {
      throw new BadRequestException(
        'Los grupos de competencia actuales solo corresponden a hapkido. Las otras artes se definirán con su reglamento.',
      );
    }
  }

  private async selectPublishedFederationList(
    connection: Connection,
    list: List,
    chain: readonly Org[],
  ) {
    if (
      !list.ownerOrgId ||
      !list.isPublished ||
      !['FEDERATION', 'LEAGUE'].includes(chain[0]?.type)
    )
      return;
    await connection
      .insert(organizationArts)
      .values({
        orgId: list.ownerOrgId,
        artId: list.artId,
        selectionMode: 'list',
        gradeListId: list.id,
      })
      .onConflictDoUpdate({
        target: [organizationArts.orgId, organizationArts.artId],
        set: { selectionMode: 'list', gradeListId: list.id },
      });
  }

  async createList(userId: string, value: unknown) {
    const input = validateList(value, 'create');
    return this.database.transaction(async (tx) => {
      const chain = await this.owner(tx, userId, input.ownerOrgId);
      const art = await this.activeArt(tx, input.artId);
      this.checkCompetitionGroups(art, input);
      const { grades: items, ...metadata } = input;
      const [list] = await tx.insert(gradeLists).values(metadata).returning();
      if (items.length)
        await tx
          .insert(grades)
          .values(items.map((grade) => ({ ...grade, listId: list.id })));
      await this.selectPublishedFederationList(tx, list, chain);
      return (await this.loadLists(tx, eq(gradeLists.id, list.id)))[0];
    });
  }

  async copyList(userId: string, value: unknown) {
    const input = validateCopy(value);
    return this.database.transaction(async (tx) => {
      const chain = await this.owner(tx, userId, input.ownerOrgId);
      const actor = await this.actor(tx, userId);
      await tx
        .select({ id: gradeLists.id })
        .from(gradeLists)
        .where(eq(gradeLists.id, input.sourceListId))
        .for('share');
      const [source] = await this.loadLists(
        tx,
        and(
          eq(gradeLists.id, input.sourceListId),
          actor.isSuperAdmin ? undefined : this.visibleFilter(chain),
        ),
      );
      if (!source)
        throw new NotFoundException('No hay una lista disponible para copiar.');
      await this.activeArt(tx, source.artId);
      const [copy] = await tx
        .insert(gradeLists)
        .values({
          artId: source.artId,
          ownerOrgId: input.ownerOrgId,
          sourceListId: source.id,
          name: input.name,
          sourceLabel: source.sourceLabel,
          sourceUrl: source.sourceUrl,
          sourceEdition: source.sourceEdition,
          sourceScope: source.sourceScope,
          sourceNotes: source.sourceNotes,
          isPublished: false,
        })
        .returning();
      if (source.grades.length)
        await tx.insert(grades).values(
          source.grades.map((grade) => ({
            listId: copy.id,
            sortOrder: grade.sortOrder,
            name: grade.name,
            family: grade.family,
            number: grade.number,
            color: grade.color,
            secondaryColor: grade.secondaryColor,
            pattern: grade.pattern,
            competitionGroup: grade.competitionGroup,
          })),
        );
      return (await this.loadLists(tx, eq(gradeLists.id, copy.id)))[0];
    });
  }

  private async ensureUnused(connection: Connection, list: List) {
    const selections = await connection
      .select()
      .from(organizationArts)
      .where(eq(organizationArts.artId, list.artId));
    if (
      selections.some(
        (selection) =>
          selection.selectionMode === 'list' &&
          selection.gradeListId === list.id,
      )
    ) {
      throw new ConflictException(
        'La lista está en uso. Cambia primero la selección de las organizaciones que la usan.',
      );
    }
    const lists = await connection
      .select()
      .from(gradeLists)
      .where(
        and(eq(gradeLists.artId, list.artId), eq(gradeLists.isPublished, true)),
      )
      .orderBy(asc(gradeLists.createdAt), asc(gradeLists.id));
    // La ausencia de configuración también significa heredar. No basta mirar
    // las filas de organization_arts para detectar consumidores de la plantilla.
    const activeOrganizations = await connection
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.isActive, true));
    for (const org of activeOrganizations) {
      const configured = selections.find((row) => row.orgId === org.id);
      if (configured && configured.selectionMode !== 'inherit') continue;
      const chain = await this.chain(connection, org.id);
      if (
        resolveCatalogSelection(
          list.artId,
          chain.map((org) => org.id),
          selections,
          lists,
        ).resolvedListId === list.id
      ) {
        throw new ConflictException(
          'Una organización está heredando esta lista. Cambia primero su selección.',
        );
      }
    }
  }

  async updateList(userId: string, rawListId: string, value: unknown) {
    const listId = catalogUuid(rawListId, 'lista');
    const input = validateList(value, 'update');
    return this.database.transaction(async (tx) => {
      const [old] = await tx
        .select()
        .from(gradeLists)
        .where(eq(gradeLists.id, listId))
        .for('update');
      if (!old) throw new NotFoundException('La lista no existe.');
      const chain = await this.owner(tx, userId, old.ownerOrgId);
      if (old.revision !== input.revision)
        throw new ConflictException(
          'La lista cambió mientras la editabas. Recárgala antes de guardar.',
        );
      const art = await this.activeArt(tx, old.artId);
      this.checkCompetitionGroups(art, input);
      if (old.isPublished && !input.isPublished)
        await this.ensureUnused(tx, old);
      const previous = await tx
        .select({ id: grades.id })
        .from(grades)
        .where(eq(grades.listId, listId));
      const ids = new Set(previous.map((grade) => grade.id));
      if (input.grades.some((grade) => grade.id && !ids.has(grade.id))) {
        throw new BadRequestException(
          'No se puede mover un grado de otra lista. Crea un grado nuevo o copia la lista.',
        );
      }
      const { grades: items, revision, ...metadata } = input;
      const [list] = await tx
        .update(gradeLists)
        .set({ ...metadata, revision: revision + 1, updatedAt: new Date() })
        .where(
          and(eq(gradeLists.id, listId), eq(gradeLists.revision, revision)),
        )
        .returning();
      if (!list)
        throw new ConflictException(
          'La lista cambió mientras la editabas. Recárgala antes de guardar.',
        );
      // Los grados retirados siguen existiendo: las referencias históricas nunca se borran.
      await tx
        .update(grades)
        .set({ isActive: false })
        .where(eq(grades.listId, listId));
      for (const { id, ...grade } of items) {
        if (id)
          await tx
            .update(grades)
            .set({ ...grade, isActive: true })
            .where(and(eq(grades.id, id), eq(grades.listId, listId)));
        else await tx.insert(grades).values({ ...grade, listId });
      }
      if (!old.isPublished && list.isPublished)
        await this.selectPublishedFederationList(tx, list, chain);
      return (await this.loadLists(tx, eq(gradeLists.id, listId)))[0];
    });
  }

  async setOrganizationArt(
    userId: string,
    rawOrgId: string,
    rawArtId: string,
    value: unknown,
  ) {
    const orgId = catalogUuid(rawOrgId, 'organización');
    const artId = catalogUuid(rawArtId, 'arte marcial');
    const input = validateSelection(value);
    return this.database.transaction(async (tx) => {
      const chain = await this.manager(tx, userId, orgId);
      await this.activeArt(tx, artId);
      // Serializa selección frente a despublicación, incluso cuando la lista se hereda.
      await tx
        .select({ id: gradeLists.id })
        .from(gradeLists)
        .where(and(this.visibleFilter(chain), eq(gradeLists.artId, artId)))
        .orderBy(asc(gradeLists.id))
        .for('share');
      const lists = await this.loadLists(
        tx,
        and(this.visibleFilter(chain), eq(gradeLists.artId, artId)),
      );
      if (
        input.gradeListId &&
        !lists.some((list) => list.id === input.gradeListId && list.isPublished)
      ) {
        throw new BadRequestException(
          'Selecciona una lista publicada y disponible para esta organización y arte marcial.',
        );
      }
      await tx
        .insert(organizationArts)
        .values({ orgId, artId, ...input })
        .onConflictDoUpdate({
          target: [organizationArts.orgId, organizationArts.artId],
          set: input,
        });
      const selections = await tx
        .select()
        .from(organizationArts)
        .where(
          inArray(
            organizationArts.orgId,
            chain.map((org) => org.id),
          ),
        );
      return resolveCatalogSelection(
        artId,
        chain.map((org) => org.id),
        selections,
        lists,
      );
    });
  }
}
