import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
} from '../../db/schema';
import { padresDe } from '../../common/apps-de-la-org';
import { cadenasDeMando } from '../../common/jerarquia';
import type { JwtPayload } from '../auth/jwt.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { avisarArtes, eleccionesDe } from './artes-de-la-org';
import {
  catalogUuid,
  validateCopy,
  validateDefaultList,
  validateList,
  validateSelection,
  type ListInput,
} from './catalog.validation';
import { listaQueRige } from './lista-que-rige';

type Connection = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;
type Pase = Pick<JwtPayload, 'sub' | 'is_super_admin'>;
type Art = typeof martialArts.$inferSelect;
type List = typeof gradeLists.$inferSelect;
type ListWithGrades = List & { grades: (typeof grades.$inferSelect)[] };

@Injectable()
export class CatalogService {
  constructor(private readonly organizations: OrganizationsService) {}

  /**
   * Deja pasar a quien puede tocar las listas de esa organización y devuelve
   * de quién hereda, ella primero. Sin organización son las plantillas.
   *
   * Quién gestiona qué lo decide `OrganizationsService`, igual que en el resto
   * del portal. Se llama ANTES de abrir la transacción: pregunta por otra
   * conexión, y PGlite solo tiene una.
   */
  private async owner(user: Pase, orgId: string | null): Promise<string[]> {
    if (!orgId) {
      if (user.is_super_admin) return [];
      throw new ForbiddenException(
        'Solo el superadministrador puede mantener las plantillas de DINAMYT.',
      );
    }
    await this.organizations.exigirGestorDe(
      user.sub,
      orgId,
      user.is_super_admin,
    );
    const padres = await padresDe([orgId]);
    if (!padres.has(orgId))
      throw new NotFoundException('La organización no existe.');
    return cadenasDeMando(padres, [orgId]).get(orgId)!;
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

  /** Las suyas, y las publicadas por DINAMYT o por quien tiene por encima. */
  private visibleFilter([orgId, ...ancestors]: readonly string[]) {
    return or(
      eq(gradeLists.ownerOrgId, orgId),
      and(
        eq(gradeLists.isPublished, true),
        or(
          isNull(gradeLists.ownerOrgId),
          inArray(gradeLists.ownerOrgId, ancestors),
        ),
      ),
    );
  }

  publicArts() {
    return db
      .select()
      .from(martialArts)
      .where(eq(martialArts.isActive, true))
      .orderBy(asc(martialArts.sortOrder), asc(martialArts.id));
  }

  async adminCatalog(user: Pase) {
    await this.owner(user, null);
    const arts = await db
      .select()
      .from(martialArts)
      .orderBy(asc(martialArts.sortOrder), asc(martialArts.id));
    return {
      arts,
      lists: await this.loadLists(db, isNull(gradeLists.ownerOrgId)),
      selections: arts.map((art) => ({
        artId: art.id,
        resolvedListId: art.defaultListId,
      })),
    };
  }

  async organizationCatalog(user: Pase, rawOrgId: string) {
    const orgId = catalogUuid(rawOrgId, 'organización');
    const chain = await this.owner(user, orgId);
    const arts = await this.publicArts();
    const lists = await this.loadLists(
      db,
      and(
        this.visibleFilter(chain),
        inArray(
          gradeLists.artId,
          arts.map((art) => art.id),
        ),
      ),
    );
    return { arts, lists, selections: await this.selections(db, chain, arts) };
  }

  /** Qué eligió en cada arte la primera organización de la cadena. */
  private async selections(
    connection: Connection,
    chain: readonly string[],
    arts: readonly Art[],
  ) {
    const [orgId, ...ancestors] = chain;
    const rows = await eleccionesDe(connection, chain);
    return arts.map((art) => {
      const ofArt = rows.filter((row) => row.artId === art.id);
      return {
        artId: art.id,
        /** `null`: no enseña este arte. */
        selectionMode:
          ofArt.find((row) => row.orgId === orgId)?.selectionMode ?? null,
        resolvedListId: listaQueRige(chain, ofArt, art.defaultListId),
        /** La que le tocaría sin elegir ninguna. */
        inheritedListId: listaQueRige(ancestors, ofArt, art.defaultListId),
      };
    });
  }

  private checkCompetitionGroups(art: Art, input: ListInput) {
    if (
      art.slug !== 'hapkido' &&
      input.grades.some((grade) => grade.competitionGroup !== null)
    ) {
      throw new BadRequestException(
        'Los grupos de competencia actuales solo corresponden a hapkido. Las otras artes se definirán con su reglamento.',
      );
    }
  }

  /** Lo que publica una organización pasa a ser lo que usa. */
  private async selectPublishedList(connection: Connection, list: List) {
    if (!list.ownerOrgId || !list.isPublished) return;
    await this.choose(connection, list.ownerOrgId, list.artId, {
      selectionMode: 'list',
      gradeListId: list.id,
    });
  }

  private async choose(
    connection: Connection,
    orgId: string,
    artId: string,
    selection: { selectionMode: string; gradeListId: string | null },
  ) {
    await connection
      .insert(organizationArts)
      .values({ orgId, artId, ...selection })
      .onConflictDoUpdate({
        target: [organizationArts.orgId, organizationArts.artId],
        set: selection,
      });
  }

  async createList(user: Pase, value: unknown) {
    const input = validateList(value, 'create');
    await this.owner(user, input.ownerOrgId);
    const created = await db.transaction(async (tx) => {
      const art = await this.activeArt(tx, input.artId);
      this.checkCompetitionGroups(art, input);
      const { grades: items, ...metadata } = input;
      const [list] = await tx.insert(gradeLists).values(metadata).returning();
      if (items.length)
        await tx
          .insert(grades)
          .values(items.map((grade) => ({ ...grade, listId: list.id })));
      await this.selectPublishedList(tx, list);
      return (await this.loadLists(tx, eq(gradeLists.id, list.id)))[0];
    });
    // Una plantilla recién creada no la usa nadie: se elige aparte.
    if (created.isPublished && created.ownerOrgId)
      await avisarArtes(created.ownerOrgId);
    return created;
  }

  async copyList(user: Pase, value: unknown) {
    const input = validateCopy(value);
    const chain = await this.owner(user, input.ownerOrgId);
    return db.transaction(async (tx) => {
      await tx
        .select({ id: gradeLists.id })
        .from(gradeLists)
        .where(eq(gradeLists.id, input.sourceListId))
        .for('share');
      const [source] = await this.loadLists(
        tx,
        and(
          eq(gradeLists.id, input.sourceListId),
          user.is_super_admin ? undefined : this.visibleFilter(chain),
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

  /** Quien la usa tiene que haber elegido otra antes de que deje de estar. */
  private async ensureUnused(connection: Connection, art: Art, list: List) {
    if (art.defaultListId === list.id)
      throw new BadRequestException(
        'Es la plantilla en uso de este arte marcial. Pon otra en uso antes de volverla a borrador.',
      );
    const inUse = await connection
      .select({ name: organizations.name })
      .from(organizationArts)
      .innerJoin(organizations, eq(organizations.id, organizationArts.orgId))
      .where(eq(organizationArts.gradeListId, list.id))
      .orderBy(asc(organizations.name))
      .limit(4);
    if (!inUse.length) return;
    const names = inUse.slice(0, 3).map((org) => org.name);
    if (inUse.length > names.length) names.push('…');
    throw new BadRequestException(
      `La lista está en uso en: ${names.join(', ')}. Hay que elegir otra allí antes de volverla a borrador.`,
    );
  }

  async updateList(user: Pase, rawListId: string, value: unknown) {
    const listId = catalogUuid(rawListId, 'lista');
    const input = validateList(value, 'update');
    // El dueño de una lista no cambia nunca: se puede mirar sin bloquearla.
    const [current] = await db
      .select({ ownerOrgId: gradeLists.ownerOrgId })
      .from(gradeLists)
      .where(eq(gradeLists.id, listId));
    if (!current) throw new NotFoundException('La lista no existe.');
    await this.owner(user, current.ownerOrgId);
    const updated = await db.transaction(async (tx) => {
      const [old] = await tx
        .select()
        .from(gradeLists)
        .where(eq(gradeLists.id, listId))
        .for('update');
      if (old.revision !== input.revision)
        throw new ConflictException(
          'La lista cambió mientras la editabas. Recárgala antes de guardar.',
        );
      const art = await this.activeArt(tx, old.artId);
      this.checkCompetitionGroups(art, input);
      if (old.isPublished && !input.isPublished)
        await this.ensureUnused(tx, art, old);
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
        .where(eq(gradeLists.id, listId))
        .returning();
      // Un grado retirado se apaga y no se borra: puede haber quien lo tenga.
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
      if (!old.isPublished) await this.selectPublishedList(tx, list);
      return (await this.loadLists(tx, eq(gradeLists.id, listId)))[0];
    });
    if (updated.isPublished) await avisarArtes(updated.ownerOrgId);
    return updated;
  }

  /** Qué lista usa una organización en un arte. Con esto, además, lo enseña. */
  async setOrganizationArt(
    user: Pase,
    rawOrgId: string,
    rawArtId: string,
    value: unknown,
  ) {
    const orgId = catalogUuid(rawOrgId, 'organización');
    const artId = catalogUuid(rawArtId, 'arte marcial');
    const input = validateSelection(value);
    const chain = await this.owner(user, orgId);
    const selection = await db.transaction(async (tx) => {
      const art = await this.activeArt(tx, artId);
      if (input.gradeListId)
        await this.lockPublished(
          tx,
          artId,
          input.gradeListId,
          this.visibleFilter(chain),
        );
      await this.choose(tx, orgId, artId, input);
      return (await this.selections(tx, chain, [art]))[0];
    });
    await avisarArtes(orgId);
    return selection;
  }

  /**
   * Deja de enseñar un arte. A nadie se le quita el cinturón: si lo vuelve a
   * enseñar, reaparecen.
   */
  async removeOrganizationArt(user: Pase, rawOrgId: string, rawArtId: string) {
    const orgId = catalogUuid(rawOrgId, 'organización');
    const artId = catalogUuid(rawArtId, 'arte marcial');
    const chain = await this.owner(user, orgId);
    const selection = await db.transaction(async (tx) => {
      const art = await this.activeArt(tx, artId);
      await tx
        .delete(organizationArts)
        .where(
          and(
            eq(organizationArts.orgId, orgId),
            eq(organizationArts.artId, artId),
          ),
        );
      return (await this.selections(tx, chain, [art]))[0];
    });
    await avisarArtes(orgId);
    return selection;
  }

  /** Qué plantilla usa en un arte quien no ha elegido lista. */
  async setDefaultList(user: Pase, rawArtId: string, value: unknown) {
    const artId = catalogUuid(rawArtId, 'arte marcial');
    const listId = validateDefaultList(value);
    await this.owner(user, null);
    await db.transaction(async (tx) => {
      await this.activeArt(tx, artId);
      await this.lockPublished(
        tx,
        artId,
        listId,
        isNull(gradeLists.ownerOrgId),
      );
      await tx
        .update(martialArts)
        .set({ defaultListId: listId })
        .where(eq(martialArts.id, artId));
    });
    await avisarArtes(null);
    return { artId, resolvedListId: listId };
  }

  /** Que nadie la vuelva a borrador mientras otro la está eligiendo. */
  private async lockPublished(
    connection: Connection,
    artId: string,
    listId: string,
    visible?: SQL,
  ) {
    const [list] = await connection
      .select({ id: gradeLists.id })
      .from(gradeLists)
      .where(
        and(
          eq(gradeLists.id, listId),
          eq(gradeLists.artId, artId),
          eq(gradeLists.isPublished, true),
          visible,
        ),
      )
      .for('share');
    if (!list)
      throw new BadRequestException(
        'Esa lista no se puede usar aquí: tiene que estar publicada y ser de este arte marcial.',
      );
  }
}
