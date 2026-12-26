-- Catálogo multiarte, fase 1. Fuentes y alcance: docs/multiarte/referencias.md.
-- Solo tablas nuevas: no toca ninguna de las que ya están en uso.
-- IDs de artes, listas y grados fijos, para poder señalarlos desde fuera.
CREATE TABLE "ecosystem"."martial_arts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" varchar(80) NOT NULL UNIQUE,
  "name" varchar(100) NOT NULL,
  "competition_enabled" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "default_list_id" uuid,
  CONSTRAINT "ck_martial_arts_order" CHECK ("sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ecosystem"."grade_lists" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "art_id" uuid NOT NULL REFERENCES "ecosystem"."martial_arts"("id"),
  "owner_org_id" uuid REFERENCES "ecosystem"."organizations"("id"),
  "source_list_id" uuid REFERENCES "ecosystem"."grade_lists"("id"),
  "name" varchar(200) NOT NULL,
  "source_label" varchar(200),
  "source_url" text,
  "source_edition" varchar(100),
  "source_scope" varchar(200),
  "source_notes" text,
  "is_published" boolean DEFAULT false NOT NULL,
  "revision" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ck_grade_lists_revision" CHECK ("revision" > 0),
  CONSTRAINT "ck_grade_lists_source_not_self" CHECK ("source_list_id" IS NULL OR "source_list_id" <> "id")
);
--> statement-breakpoint
CREATE INDEX "ix_grade_lists_art" ON "ecosystem"."grade_lists" ("art_id");
--> statement-breakpoint
CREATE INDEX "ix_grade_lists_owner" ON "ecosystem"."grade_lists" ("owner_org_id");
--> statement-breakpoint
CREATE INDEX "ix_grade_lists_source" ON "ecosystem"."grade_lists" ("source_list_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_grade_lists_id_art" ON "ecosystem"."grade_lists" ("id", "art_id");
--> statement-breakpoint
-- La plantilla que rige donde nadie ha elegido otra. El arte va en la llave
-- para que no pueda ser la de otro arte.
ALTER TABLE "ecosystem"."martial_arts"
  ADD CONSTRAINT "fk_martial_arts_default_list" FOREIGN KEY ("default_list_id", "id")
  REFERENCES "ecosystem"."grade_lists"("id", "art_id");
--> statement-breakpoint
CREATE TABLE "ecosystem"."grades" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "list_id" uuid NOT NULL REFERENCES "ecosystem"."grade_lists"("id"),
  "sort_order" integer NOT NULL,
  "name" varchar(50) NOT NULL,
  "family" varchar(20) NOT NULL,
  "number" integer,
  "color" varchar(7) NOT NULL,
  "secondary_color" varchar(7),
  "pattern" varchar(20) DEFAULT 'solid' NOT NULL,
  "competition_group" varchar(30),
  "is_active" boolean DEFAULT true NOT NULL,
  CONSTRAINT "ck_grades_order" CHECK ("sort_order" > 0),
  CONSTRAINT "ck_grades_number" CHECK ("number" IS NULL OR "number" > 0),
  CONSTRAINT "ck_grades_color" CHECK (
    "color" ~ '^#[0-9a-f]{6}$'
    AND ("secondary_color" IS NULL OR "secondary_color" ~ '^#[0-9a-f]{6}$')
  ),
  CONSTRAINT "ck_grades_pattern" CHECK ("pattern" IN ('solid', 'stripe', 'tip', 'bicolor', 'bands'))
);
--> statement-breakpoint
CREATE INDEX "ix_grades_list_order" ON "ecosystem"."grades" ("list_id", "sort_order");
--> statement-breakpoint
-- CASCADE: qué arte enseña y con qué lista es configuración de la organización.
-- Sin él, ningún club se podría eliminar: abajo cada uno recibe una fila.
CREATE TABLE "ecosystem"."organization_arts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "ecosystem"."organizations"("id") ON DELETE CASCADE,
  "art_id" uuid NOT NULL REFERENCES "ecosystem"."martial_arts"("id"),
  "selection_mode" varchar(10) DEFAULT 'inherit' NOT NULL,
  "grade_list_id" uuid,
  CONSTRAINT "fk_organization_arts_list_art" FOREIGN KEY ("grade_list_id", "art_id")
    REFERENCES "ecosystem"."grade_lists"("id", "art_id"),
  CONSTRAINT "ck_organization_arts_selection" CHECK (
    ("selection_mode" = 'list' AND "grade_list_id" IS NOT NULL)
    OR ("selection_mode" IN ('inherit', 'none') AND "grade_list_id" IS NULL)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_organization_arts_org_art" ON "ecosystem"."organization_arts" ("org_id", "art_id");
--> statement-breakpoint
CREATE INDEX "ix_organization_arts_art" ON "ecosystem"."organization_arts" ("art_id");
--> statement-breakpoint
CREATE INDEX "ix_organization_arts_list" ON "ecosystem"."organization_arts" ("grade_list_id");
--> statement-breakpoint
INSERT INTO "ecosystem"."martial_arts" ("id", "slug", "name", "competition_enabled", "sort_order") VALUES
  ('a1000000-0000-4000-8000-000000000001', 'hapkido', 'Hapkido', true, 1),
  ('a1000000-0000-4000-8000-000000000002', 'taekwondo', 'Taekwondo', false, 2),
  ('a1000000-0000-4000-8000-000000000003', 'kickboxing', 'Kickboxing', false, 3),
  ('a1000000-0000-4000-8000-000000000004', 'karate', 'Karate', false, 4),
  ('a1000000-0000-4000-8000-000000000005', 'judo', 'Judo', false, 5);
--> statement-breakpoint
-- owner_org_id NULL identifica las plantillas DINAMYT. La procedencia se
-- conserva por lista: una referencia de competición no define sus colores.
INSERT INTO "ecosystem"."grade_lists"
  ("id", "art_id", "name", "source_label", "source_url", "source_edition", "source_scope", "source_notes", "is_published")
VALUES
  ('b1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Hapkido · lista local DINAMYT (clubes GHA)', 'DINAMYT · lista local de clubes GHA', 'https://ghahapkido.com/resources/korean-language-used-in-hapkido/', 'catálogo local existente · 16-11-2026', 'Compatibilidad local de los clubes GHA en DINAMYT', 'Consulta 16-11-2026. Los once cinturones que ya usaban los clubes en DINAMYT, con los grupos de sus campeonatos. GHA deja los colores al maestro o a la escuela: esta lista no es una escala universal de GHA, y por eso no lleva números de gup ni de dan.', true),
  ('b1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002', 'Taekwondo · DTU · 12-09-2026', 'Deutsche Taekwondo Union (DTU)', 'https://www.dtu.de/fileadmin/Downloads/Ordnungen/2026/10.1_PO_Stand_12.09.2026.pdf', '12-09-2026', 'Tabla nacional alemana DTU; no escala universal WT', 'Consulta 15-11-2026. Página 4, tabla general: 10.º–1.º kup, 1.º–3.º poom, 1.º–9.º dan. Franja para los kup intermedios. No se mezcla el 4.º poom de Kukkiwon ni variantes posteriores con marrón.', true),
  ('b1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000003', 'Kickboxing · WAKO · abril 2025', 'WAKO Grading Syllabus Committee', 'https://www.wako.sport/_files/ugd/6445bf_cae3b433b30e4526b97928d02379485f.pdf', 'abril 2025', 'Programa internacional de adopción opcional', 'Consulta 15-11-2026. Programa de 43 páginas; secuencia en páginas 3, 7, 12, 17, 21, 25, 31, 36 y 41–43. Los colores iniciales no tienen número kyu. Incluye 1.º–7.º dan; no amplía al 8.º–10.º dan del procedimiento separado de certificación.', true),
  ('b1000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000004', 'Karate · IOGKF España · seis kyu', 'IOGKF España', 'https://iogkfspain.com/graduaciones/', 'sin edición indicada · consulta 15-11-2026', 'Adaptación española de seis kyu de IOGKF España', 'Consulta 15-11-2026. Correspondencia propia de esta asociación: 6.º–1.º kyu y 1.º–10.º dan. No se atribuye a WKF, RFEK ni a todos los estilos o clubes colombianos.', true),
  ('b1000000-0000-4000-8000-000000000005', 'a1000000-0000-4000-8000-000000000005', 'Judo · referencia IJF 2026', 'International Judo Federation (IJF)', 'https://78884ca60822a34fb0e6-082b8fd5551e97bc65e327988b444396.ssl.cf3.rackcdn.com/up/2026/03/BeltGradesGuide_2026v12-177270-1772700594.pdf', '2026', 'Guía pedagógica IJF y referencia de colores Dan', 'Consulta 15-11-2026. La guía vincula amarillo 5.º kyu hasta marrón 1.º; blanco inicial sin número. La guía es adaptable, no obligatoria para cada profesor. Colores Dan documentados separadamente en https://ijf.org/news/the-belt-myth-and-reality-of-an-essential-symbol : 1.º–5.º negro, 6.º–8.º rojo/blanco en bandas, 9.º–10.º rojo.', true);
--> statement-breakpoint
-- Grupos competitivos SOLO para el hapkido local ya operativo.
-- "local" conserva colores sin inventar grados numerados; "Negro" no es 1.º dan.
-- Los tonos son los que ya pinta Membresías, para que ningún club vea otros.
INSERT INTO "ecosystem"."grades"
  ("id", "list_id", "sort_order", "name", "family", "number", "color", "secondary_color", "pattern", "competition_group")
VALUES
  ('c1000000-0000-4000-8000-000000010001', 'b1000000-0000-4000-8000-000000000001', 1, 'Blanco', 'local', NULL, '#f3f1e8', NULL, 'solid', 'BLANCO'),
  ('c1000000-0000-4000-8000-000000010002', 'b1000000-0000-4000-8000-000000000001', 2, 'Amarillo', 'local', NULL, '#f5d020', NULL, 'solid', 'PRINCIPIANTE'),
  ('c1000000-0000-4000-8000-000000010003', 'b1000000-0000-4000-8000-000000000001', 3, 'Naranja', 'local', NULL, '#f28c28', NULL, 'solid', 'PRINCIPIANTE'),
  ('c1000000-0000-4000-8000-000000010004', 'b1000000-0000-4000-8000-000000000001', 4, 'Naranja/Verde', 'local', NULL, '#f28c28', '#3ecf8e', 'bicolor', 'PRINCIPIANTE'),
  ('c1000000-0000-4000-8000-000000010005', 'b1000000-0000-4000-8000-000000000001', 5, 'Verde', 'local', NULL, '#3ecf8e', NULL, 'solid', 'INTERMEDIO'),
  ('c1000000-0000-4000-8000-000000010006', 'b1000000-0000-4000-8000-000000000001', 6, 'Verde/Azul', 'local', NULL, '#3ecf8e', '#2266ff', 'bicolor', 'INTERMEDIO'),
  ('c1000000-0000-4000-8000-000000010007', 'b1000000-0000-4000-8000-000000000001', 7, 'Azul', 'local', NULL, '#2266ff', NULL, 'solid', 'INTERMEDIO'),
  ('c1000000-0000-4000-8000-000000010008', 'b1000000-0000-4000-8000-000000000001', 8, 'Rojo', 'local', NULL, '#e8002a', NULL, 'solid', 'AVANZADO'),
  ('c1000000-0000-4000-8000-000000010009', 'b1000000-0000-4000-8000-000000000001', 9, 'Marrón', 'local', NULL, '#7b4b2a', NULL, 'solid', 'AVANZADO'),
  ('c1000000-0000-4000-8000-000000010010', 'b1000000-0000-4000-8000-000000000001', 10, 'Marrón/Negro', 'local', NULL, '#7b4b2a', '#1a1a1a', 'bicolor', 'AVANZADO'),
  ('c1000000-0000-4000-8000-000000010011', 'b1000000-0000-4000-8000-000000000001', 11, 'Negro', 'local', NULL, '#1a1a1a', NULL, 'solid', 'NEGRO'),
  ('c1000000-0000-4000-8000-000000020001', 'b1000000-0000-4000-8000-000000000002', 1, '10.º kup', 'kup', 10, '#f3f1e8', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020002', 'b1000000-0000-4000-8000-000000000002', 2, '9.º kup', 'kup', 9, '#f3f1e8', '#f5d020', 'stripe', NULL),
  ('c1000000-0000-4000-8000-000000020003', 'b1000000-0000-4000-8000-000000000002', 3, '8.º kup', 'kup', 8, '#f5d020', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020004', 'b1000000-0000-4000-8000-000000000002', 4, '7.º kup', 'kup', 7, '#f5d020', '#3ecf8e', 'stripe', NULL),
  ('c1000000-0000-4000-8000-000000020005', 'b1000000-0000-4000-8000-000000000002', 5, '6.º kup', 'kup', 6, '#3ecf8e', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020006', 'b1000000-0000-4000-8000-000000000002', 6, '5.º kup', 'kup', 5, '#3ecf8e', '#2266ff', 'stripe', NULL),
  ('c1000000-0000-4000-8000-000000020007', 'b1000000-0000-4000-8000-000000000002', 7, '4.º kup', 'kup', 4, '#2266ff', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020008', 'b1000000-0000-4000-8000-000000000002', 8, '3.º kup', 'kup', 3, '#2266ff', '#e8002a', 'stripe', NULL),
  ('c1000000-0000-4000-8000-000000020009', 'b1000000-0000-4000-8000-000000000002', 9, '2.º kup', 'kup', 2, '#e8002a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020010', 'b1000000-0000-4000-8000-000000000002', 10, '1.º kup', 'kup', 1, '#e8002a', '#1a1a1a', 'stripe', NULL),
  ('c1000000-0000-4000-8000-000000020011', 'b1000000-0000-4000-8000-000000000002', 11, '1.º poom', 'poom', 1, '#e8002a', '#1a1a1a', 'bicolor', NULL),
  ('c1000000-0000-4000-8000-000000020012', 'b1000000-0000-4000-8000-000000000002', 12, '2.º poom', 'poom', 2, '#e8002a', '#1a1a1a', 'bicolor', NULL),
  ('c1000000-0000-4000-8000-000000020013', 'b1000000-0000-4000-8000-000000000002', 13, '3.º poom', 'poom', 3, '#e8002a', '#1a1a1a', 'bicolor', NULL),
  ('c1000000-0000-4000-8000-000000020014', 'b1000000-0000-4000-8000-000000000002', 14, '1.º dan', 'dan', 1, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020015', 'b1000000-0000-4000-8000-000000000002', 15, '2.º dan', 'dan', 2, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020016', 'b1000000-0000-4000-8000-000000000002', 16, '3.º dan', 'dan', 3, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020017', 'b1000000-0000-4000-8000-000000000002', 17, '4.º dan', 'dan', 4, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020018', 'b1000000-0000-4000-8000-000000000002', 18, '5.º dan', 'dan', 5, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020019', 'b1000000-0000-4000-8000-000000000002', 19, '6.º dan', 'dan', 6, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020020', 'b1000000-0000-4000-8000-000000000002', 20, '7.º dan', 'dan', 7, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020021', 'b1000000-0000-4000-8000-000000000002', 21, '8.º dan', 'dan', 8, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000020022', 'b1000000-0000-4000-8000-000000000002', 22, '9.º dan', 'dan', 9, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030001', 'b1000000-0000-4000-8000-000000000003', 1, 'Blanco', 'local', NULL, '#f3f1e8', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030002', 'b1000000-0000-4000-8000-000000000003', 2, 'Amarillo', 'local', NULL, '#f5d020', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030003', 'b1000000-0000-4000-8000-000000000003', 3, 'Naranja', 'local', NULL, '#f28c28', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030004', 'b1000000-0000-4000-8000-000000000003', 4, 'Verde', 'local', NULL, '#3ecf8e', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030005', 'b1000000-0000-4000-8000-000000000003', 5, 'Azul', 'local', NULL, '#2266ff', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030006', 'b1000000-0000-4000-8000-000000000003', 6, 'Marrón', 'local', NULL, '#7b4b2a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030007', 'b1000000-0000-4000-8000-000000000003', 7, '1.º dan', 'dan', 1, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030008', 'b1000000-0000-4000-8000-000000000003', 8, '2.º dan', 'dan', 2, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030009', 'b1000000-0000-4000-8000-000000000003', 9, '3.º dan', 'dan', 3, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030010', 'b1000000-0000-4000-8000-000000000003', 10, '4.º dan', 'dan', 4, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030011', 'b1000000-0000-4000-8000-000000000003', 11, '5.º dan', 'dan', 5, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030012', 'b1000000-0000-4000-8000-000000000003', 12, '6.º dan', 'dan', 6, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000030013', 'b1000000-0000-4000-8000-000000000003', 13, '7.º dan', 'dan', 7, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040001', 'b1000000-0000-4000-8000-000000000004', 1, '6.º kyu', 'kyu', 6, '#f3f1e8', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040002', 'b1000000-0000-4000-8000-000000000004', 2, '5.º kyu', 'kyu', 5, '#f5d020', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040003', 'b1000000-0000-4000-8000-000000000004', 3, '4.º kyu', 'kyu', 4, '#f28c28', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040004', 'b1000000-0000-4000-8000-000000000004', 4, '3.º kyu', 'kyu', 3, '#3ecf8e', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040005', 'b1000000-0000-4000-8000-000000000004', 5, '2.º kyu', 'kyu', 2, '#2266ff', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040006', 'b1000000-0000-4000-8000-000000000004', 6, '1.º kyu', 'kyu', 1, '#7b4b2a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040007', 'b1000000-0000-4000-8000-000000000004', 7, '1.º dan', 'dan', 1, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040008', 'b1000000-0000-4000-8000-000000000004', 8, '2.º dan', 'dan', 2, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040009', 'b1000000-0000-4000-8000-000000000004', 9, '3.º dan', 'dan', 3, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040010', 'b1000000-0000-4000-8000-000000000004', 10, '4.º dan', 'dan', 4, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040011', 'b1000000-0000-4000-8000-000000000004', 11, '5.º dan', 'dan', 5, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040012', 'b1000000-0000-4000-8000-000000000004', 12, '6.º dan', 'dan', 6, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040013', 'b1000000-0000-4000-8000-000000000004', 13, '7.º dan', 'dan', 7, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040014', 'b1000000-0000-4000-8000-000000000004', 14, '8.º dan', 'dan', 8, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040015', 'b1000000-0000-4000-8000-000000000004', 15, '9.º dan', 'dan', 9, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000040016', 'b1000000-0000-4000-8000-000000000004', 16, '10.º dan', 'dan', 10, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050001', 'b1000000-0000-4000-8000-000000000005', 1, 'Blanco', 'local', NULL, '#f3f1e8', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050002', 'b1000000-0000-4000-8000-000000000005', 2, '5.º kyu', 'kyu', 5, '#f5d020', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050003', 'b1000000-0000-4000-8000-000000000005', 3, '4.º kyu', 'kyu', 4, '#f28c28', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050004', 'b1000000-0000-4000-8000-000000000005', 4, '3.º kyu', 'kyu', 3, '#3ecf8e', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050005', 'b1000000-0000-4000-8000-000000000005', 5, '2.º kyu', 'kyu', 2, '#2266ff', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050006', 'b1000000-0000-4000-8000-000000000005', 6, '1.º kyu', 'kyu', 1, '#7b4b2a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050007', 'b1000000-0000-4000-8000-000000000005', 7, '1.º dan', 'dan', 1, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050008', 'b1000000-0000-4000-8000-000000000005', 8, '2.º dan', 'dan', 2, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050009', 'b1000000-0000-4000-8000-000000000005', 9, '3.º dan', 'dan', 3, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050010', 'b1000000-0000-4000-8000-000000000005', 10, '4.º dan', 'dan', 4, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050011', 'b1000000-0000-4000-8000-000000000005', 11, '5.º dan', 'dan', 5, '#1a1a1a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050012', 'b1000000-0000-4000-8000-000000000005', 12, '6.º dan', 'dan', 6, '#e8002a', '#f3f1e8', 'bands', NULL),
  ('c1000000-0000-4000-8000-000000050013', 'b1000000-0000-4000-8000-000000000005', 13, '7.º dan', 'dan', 7, '#e8002a', '#f3f1e8', 'bands', NULL),
  ('c1000000-0000-4000-8000-000000050014', 'b1000000-0000-4000-8000-000000000005', 14, '8.º dan', 'dan', 8, '#e8002a', '#f3f1e8', 'bands', NULL),
  ('c1000000-0000-4000-8000-000000050015', 'b1000000-0000-4000-8000-000000000005', 15, '9.º dan', 'dan', 9, '#e8002a', NULL, 'solid', NULL),
  ('c1000000-0000-4000-8000-000000050016', 'b1000000-0000-4000-8000-000000000005', 16, '10.º dan', 'dan', 10, '#e8002a', NULL, 'solid', NULL);
--> statement-breakpoint
-- Una plantilla por arte: rige ella mientras nadie elija otra.
UPDATE "ecosystem"."martial_arts" AS a
   SET "default_list_id" = l."id"
  FROM "ecosystem"."grade_lists" AS l
 WHERE l."art_id" = a."id";
--> statement-breakpoint
-- Los clubes que ya existen son de hapkido. Heredan: usan la lista local de
-- siempre hasta que su federación publique la suya. ACADEMY es un club con
-- otro nombre en todo el servicio (OrganizationsService).
INSERT INTO "ecosystem"."organization_arts" ("org_id", "art_id", "selection_mode")
SELECT "id", 'a1000000-0000-4000-8000-000000000001', 'inherit'
  FROM "ecosystem"."organizations"
 WHERE "type" IN ('CLUB', 'ACADEMY');
