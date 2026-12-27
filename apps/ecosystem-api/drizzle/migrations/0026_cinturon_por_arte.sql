-- Varias artes, fase 2: el cinturón de la persona apunta al grado del catálogo.
--
-- "current_grade" sigue siendo el nombre que tenía al otorgarlo, y "grade_order"
-- el puesto: editar una lista no reescribe lo que ya se otorgó.
ALTER TABLE "ecosystem"."user_disciplines"
  ADD COLUMN "grade_id" uuid REFERENCES "ecosystem"."grades"("id"),
  ADD COLUMN "grade_order" integer;
--> statement-breakpoint
-- Se enlaza lo que coincide exacto con la plantilla del arte. Lo demás conserva
-- su texto y queda sin enlazar: no se adivina qué cinturón quiso decir.
UPDATE "ecosystem"."user_disciplines" AS d
   SET "grade_id" = g."id", "grade_order" = g."sort_order"
  FROM "ecosystem"."martial_arts" AS a
  JOIN "ecosystem"."grades" AS g ON g."list_id" = a."default_list_id"
 WHERE a."slug" = d."discipline"
   AND g."name" = d."current_grade";
--> statement-breakpoint
-- Un cinturón por persona y arte. El código ya lo cumplía; ahora también la base.
CREATE UNIQUE INDEX "uq_user_disciplines_user_art"
  ON "ecosystem"."user_disciplines" ("user_id", "discipline");
--> statement-breakpoint
-- Los clubes fundados después de la 0025 nacieron sin arte: todavía no se
-- preguntaba cuál. Siguen con los cinturones de hapkido, como hasta hoy.
INSERT INTO "ecosystem"."organization_arts" ("org_id", "art_id", "selection_mode")
SELECT o."id", 'a1000000-0000-4000-8000-000000000001', 'inherit'
  FROM "ecosystem"."organizations" AS o
 WHERE o."type" IN ('CLUB', 'ACADEMY')
   AND NOT EXISTS (
     SELECT 1 FROM "ecosystem"."organization_arts" AS a WHERE a."org_id" = o."id"
   );
