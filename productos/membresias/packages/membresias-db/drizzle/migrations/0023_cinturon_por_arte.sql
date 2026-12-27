-- ═══════════════════════════════════════════════════════════════════════════
-- 0023 · Las artes del club y el cinturón por arte
-- ═══════════════════════════════════════════════════════════════════════════
--
-- `orgs.arts` es lo que enseña el club: cada arte con sus grados, o con
-- `grades: null` si en ese arte no usa cinturones. Lo manda el portal entero
-- cada vez; un club sin portal lo elige aquí. `[]` es que todavía no lo ha dicho.
--
-- `user_belts` es lo que entrena cada persona y qué cinturón lleva. Guarda el
-- nombre, el puesto y los colores, y no solo el id del grado: el nombre es el
-- que tenía el cinturón el día que se lo ganó, aunque la lista cambie después.
-- Una fila sin `name` es que lo entrena y aún no tiene. Sin llave foránea al
-- grado, porque el catálogo vive en el portal.
--
-- `users.belt` se queda una versión sin que nadie la lea, por si hay que volver
-- atrás.

ALTER TABLE "membresias"."orgs"
  ADD COLUMN IF NOT EXISTS "arts" jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "membresias"."user_belts" (
  "user_id" uuid NOT NULL REFERENCES "membresias"."users"("id") ON DELETE CASCADE,
  "art" varchar(80) NOT NULL,
  "grade_id" uuid,
  "name" varchar(50),
  "sort_order" integer,
  "color" varchar(7),
  "secondary_color" varchar(7),
  "pattern" varchar(20),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "user_belts_user_id_art_pk" PRIMARY KEY ("user_id", "art")
);
--> statement-breakpoint
ALTER TABLE "membresias"."user_belts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "membresias"."user_belts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "user_belts_por_club" ON "membresias"."user_belts"
  USING (membresias.acceso_total()
    OR EXISTS (
      SELECT 1 FROM "membresias"."users" u
      WHERE u.id = user_id AND u.org_id = membresias.org_actual()
    ))
  WITH CHECK (membresias.acceso_total()
    OR EXISTS (
      SELECT 1 FROM "membresias"."users" u
      WHERE u.id = user_id AND u.org_id = membresias.org_actual()
    ));
--> statement-breakpoint
-- Lo que sigue escribe en todos los clubes, y con RLS forzado eso pide este
-- permiso: sin él tocaría cero filas sin dar error (ver la 0011).
SELECT set_config('app.acceso_total', 'on', true);
--> statement-breakpoint
-- Los clubes que ya existían enseñan hapkido con los once grados de siempre.
-- Los ids son los del catálogo del portal (su migración 0025).
UPDATE "membresias"."orgs" SET "arts" = $json$[
  {
    "slug": "hapkido",
    "name": "Hapkido",
    "grades": [
      {"id": "c1000000-0000-4000-8000-000000010001", "name": "Blanco", "sortOrder": 1, "color": "#f3f1e8", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010002", "name": "Amarillo", "sortOrder": 2, "color": "#f5d020", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010003", "name": "Naranja", "sortOrder": 3, "color": "#f28c28", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010004", "name": "Naranja/Verde", "sortOrder": 4, "color": "#f28c28", "secondaryColor": "#3ecf8e", "pattern": "bicolor"},
      {"id": "c1000000-0000-4000-8000-000000010005", "name": "Verde", "sortOrder": 5, "color": "#3ecf8e", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010006", "name": "Verde/Azul", "sortOrder": 6, "color": "#3ecf8e", "secondaryColor": "#2266ff", "pattern": "bicolor"},
      {"id": "c1000000-0000-4000-8000-000000010007", "name": "Azul", "sortOrder": 7, "color": "#2266ff", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010008", "name": "Rojo", "sortOrder": 8, "color": "#e8002a", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010009", "name": "Marrón", "sortOrder": 9, "color": "#7b4b2a", "secondaryColor": null, "pattern": "solid"},
      {"id": "c1000000-0000-4000-8000-000000010010", "name": "Marrón/Negro", "sortOrder": 10, "color": "#7b4b2a", "secondaryColor": "#1a1a1a", "pattern": "bicolor"},
      {"id": "c1000000-0000-4000-8000-000000010011", "name": "Negro", "sortOrder": 11, "color": "#1a1a1a", "secondaryColor": null, "pattern": "solid"}
    ]
  }
]$json$::jsonb;
--> statement-breakpoint
-- El cinturón de cada alumno, enlazado por su nombre exacto. Uno que no esté en
-- la lista conserva su texto, sin enlace.
INSERT INTO "membresias"."user_belts"
  ("user_id", "art", "grade_id", "name", "sort_order", "color", "secondary_color", "pattern")
SELECT u."id", 'hapkido', g."id", u."belt", g."sortOrder", g."color", g."secondaryColor", g."pattern"
  FROM "membresias"."users" u
  JOIN "membresias"."orgs" o ON o."id" = u."org_id"
  LEFT JOIN LATERAL jsonb_to_recordset(o."arts" -> 0 -> 'grades') AS g(
    "id" uuid, "name" text, "sortOrder" integer, "color" text, "secondaryColor" text, "pattern" text
  ) ON g."name" = u."belt"
 WHERE u."belt" IS NOT NULL AND u."belt" <> '';
--> statement-breakpoint
SELECT set_config('app.acceso_total', 'off', true);
