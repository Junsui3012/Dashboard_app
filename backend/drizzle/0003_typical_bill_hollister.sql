ALTER TYPE "public"."error_type_enum" ADD VALUE 'other';--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "strict_success" boolean DEFAULT false NOT NULL;