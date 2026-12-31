-- Academy pasa a ir por clubes.
--
-- Lo que se publica y lo que se rinde es de un club; las artes, los cinturones,
-- la gente y lo que es cada quien se copian del portal.
--
-- Lo guardado hasta aquí no dice de qué club es y no se puede adivinar, así que
-- con algo dentro la migración se para sin tocar nada. Academy no había salido
-- a producción: solo puede pasar en una base local, y esa se crea de nuevo.
DO $$
DECLARE
  tabla text;
  hay boolean;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'contents', 'evaluations', 'enrollments', 'reference_figures',
    'announcements', 'question_bank', 'teacher_martial_arts',
    'teacher_requests', 'notifications', 'activity_log'
  ] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM academy.%I)', tabla) INTO hay;
    IF hay THEN
      RAISE EXCEPTION 'Esta base de Academy es de antes de los clubes y tiene datos en "%". Si es una base local de pruebas, bórrala y créala de nuevo.', tabla;
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
-- El catálogo sembrado a mano: el del portal llega con sus propios ids.
DELETE FROM "academy"."grades";
--> statement-breakpoint
DELETE FROM "academy"."martial_arts";
--> statement-breakpoint
CREATE TABLE "academy"."club_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "academy"."rol_academy" NOT NULL,
	"suspended" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "academy"."clubs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"logo_url" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "academy"."club_arts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" uuid NOT NULL,
	"martial_art_id" uuid NOT NULL,
	"grade_list_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "academy"."grade_lists" (
	"id" uuid PRIMARY KEY NOT NULL,
	"martial_art_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
DROP INDEX "academy"."ix_activity_type";
--> statement-breakpoint
DROP INDEX "academy"."uq_teacher_art";
--> statement-breakpoint
DROP INDEX "academy"."uq_enrollment";
--> statement-breakpoint
ALTER TABLE "academy"."grades" ALTER COLUMN "id" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "academy"."academy_users" ALTER COLUMN "full_name" SET DATA TYPE varchar(200);
--> statement-breakpoint
ALTER TABLE "academy"."academy_users" ALTER COLUMN "email" SET DATA TYPE varchar(200);
--> statement-breakpoint
ALTER TABLE "academy"."enrollments" ALTER COLUMN "current_grade_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."grade_advancements" ALTER COLUMN "approved_by_name" SET DATA TYPE varchar(200);
--> statement-breakpoint
ALTER TABLE "academy"."contents" ALTER COLUMN "grade_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."evaluations" ALTER COLUMN "grade_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."announcements" ALTER COLUMN "created_by_name" SET DATA TYPE varchar(200);
--> statement-breakpoint
ALTER TABLE "academy"."reference_figures" ALTER COLUMN "grade_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."grades" ADD COLUMN "grade_list_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."grades" ADD COLUMN "color" varchar(7) NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."grades" ADD COLUMN "secondary_color" varchar(7);
--> statement-breakpoint
ALTER TABLE "academy"."grades" ADD COLUMN "pattern" varchar(20) DEFAULT 'solid' NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."grades" ADD COLUMN "updated_at" timestamp DEFAULT now();
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" ADD COLUMN "slug" varchar(80) NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."teacher_martial_arts" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."enrollments" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."enrollments" ADD COLUMN "belt_name" varchar(80);
--> statement-breakpoint
ALTER TABLE "academy"."enrollments" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."contents" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."evaluations" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."announcements" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."notifications" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."reference_figures" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."activity_log" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."question_bank" ADD COLUMN "club_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "academy"."club_members" ADD CONSTRAINT "club_members_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."club_arts" ADD CONSTRAINT "club_arts_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."club_arts" ADD CONSTRAINT "club_arts_martial_art_id_martial_arts_id_fk" FOREIGN KEY ("martial_art_id") REFERENCES "academy"."martial_arts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."club_arts" ADD CONSTRAINT "club_arts_grade_list_id_grade_lists_id_fk" FOREIGN KEY ("grade_list_id") REFERENCES "academy"."grade_lists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."grade_lists" ADD CONSTRAINT "grade_lists_martial_art_id_martial_arts_id_fk" FOREIGN KEY ("martial_art_id") REFERENCES "academy"."martial_arts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_club_member" ON "academy"."club_members" USING btree ("club_id","user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_club_art" ON "academy"."club_arts" USING btree ("club_id","martial_art_id");
--> statement-breakpoint
ALTER TABLE "academy"."grades" ADD CONSTRAINT "grades_grade_list_id_grade_lists_id_fk" FOREIGN KEY ("grade_list_id") REFERENCES "academy"."grade_lists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."teacher_martial_arts" ADD CONSTRAINT "teacher_martial_arts_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."enrollments" ADD CONSTRAINT "enrollments_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."contents" ADD CONSTRAINT "contents_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."evaluations" ADD CONSTRAINT "evaluations_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."announcements" ADD CONSTRAINT "announcements_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."notifications" ADD CONSTRAINT "notifications_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."reference_figures" ADD CONSTRAINT "reference_figures_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."activity_log" ADD CONSTRAINT "activity_log_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academy"."question_bank" ADD CONSTRAINT "question_bank_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "academy"."clubs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ix_grade_list" ON "academy"."grades" USING btree ("grade_list_id");
--> statement-breakpoint
CREATE INDEX "ix_content_club" ON "academy"."contents" USING btree ("club_id","martial_art_id");
--> statement-breakpoint
CREATE INDEX "ix_evaluation_club" ON "academy"."evaluations" USING btree ("club_id","martial_art_id");
--> statement-breakpoint
CREATE INDEX "ix_announcement_club" ON "academy"."announcements" USING btree ("club_id","martial_art_id");
--> statement-breakpoint
CREATE INDEX "ix_figure_club" ON "academy"."reference_figures" USING btree ("club_id","martial_art_id");
--> statement-breakpoint
CREATE INDEX "ix_activity_club" ON "academy"."activity_log" USING btree ("club_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_teacher_art" ON "academy"."teacher_martial_arts" USING btree ("club_id","teacher_user_id","martial_art_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_enrollment" ON "academy"."enrollments" USING btree ("club_id","student_user_id","martial_art_id");
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" ADD CONSTRAINT "martial_arts_slug_unique" UNIQUE("slug");
--> statement-breakpoint
DROP TABLE "academy"."teacher_requests" CASCADE;
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" DROP CONSTRAINT "martial_arts_name_unique";
--> statement-breakpoint
ALTER TABLE "academy"."grades" DROP CONSTRAINT "grades_martial_art_id_martial_arts_id_fk";
--> statement-breakpoint
DROP INDEX "academy"."uq_grade_order";
--> statement-breakpoint
DROP INDEX "academy"."uq_grade_name";
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" ALTER COLUMN "name" SET DATA TYPE varchar(100);
--> statement-breakpoint
ALTER TABLE "academy"."grades" DROP COLUMN "martial_art_id";
--> statement-breakpoint
ALTER TABLE "academy"."grades" DROP COLUMN "group_name";
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" DROP COLUMN "description";
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" DROP COLUMN "federation";
--> statement-breakpoint
ALTER TABLE "academy"."martial_arts" DROP COLUMN "is_active";
--> statement-breakpoint
ALTER TABLE "academy"."academy_users" DROP COLUMN "local_role";
--> statement-breakpoint
ALTER TABLE "academy"."academy_users" DROP COLUMN "suspended";
--> statement-breakpoint
ALTER TABLE "academy"."academy_users" DROP COLUMN "deleted_at";
--> statement-breakpoint
DROP TYPE "academy"."estado_solicitud";
