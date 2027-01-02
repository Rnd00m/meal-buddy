CREATE SCHEMA IF NOT EXISTS "meal_buddy";
--> statement-breakpoint
REVOKE ALL ON SCHEMA meal_buddy FROM PUBLIC;
--> statement-breakpoint
SET LOCAL search_path = meal_buddy, pg_catalog;
--> statement-breakpoint
CREATE DOMAIN business_id AS uuid CHECK (value::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab]');
--> statement-breakpoint
CREATE TYPE "meal_buddy"."user_permission" AS ENUM('invite_users');--> statement-breakpoint
CREATE TYPE "meal_buddy"."user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "meal_buddy"."cookbook_type" AS ENUM('personal', 'family');--> statement-breakpoint
CREATE TYPE "meal_buddy"."recipe_source" AS ENUM('manual', 'url', 'ocr', 'share');--> statement-breakpoint
CREATE TABLE "meal_buddy"."user_identities" (
	"provider" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider_user_id" text NOT NULL,
	"user_id" "business_id" NOT NULL,
	CONSTRAINT "user_identities_provider_provider_user_id_pk" PRIMARY KEY("provider","provider_user_id"),
	CONSTRAINT "user_identities_provider_user_id_unique" UNIQUE("provider","user_id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."user_permissions" (
	"user_id" "business_id" NOT NULL,
	"permission" "user_permission" NOT NULL,
	"granted_by" "business_id",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_permissions_user_id_permission_pk" PRIMARY KEY("user_id","permission")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."users" (
	"id" "business_id" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."cookbooks" (
	"id" "business_id" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" "cookbook_type" DEFAULT 'personal' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"owner_id" "business_id" NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL,
	"stamp" "business_id" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."invitations" (
	"digest" text PRIMARY KEY NOT NULL,
	"cookbook_id" "business_id",
	"created_by" "business_id" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"allows_signup" boolean NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."cookbook_members" (
	"cookbook_id" "business_id" NOT NULL,
	"user_id" "business_id" NOT NULL,
	"personal" boolean NOT NULL,
	"active" boolean NOT NULL,
	"joined_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "cookbook_members_cookbook_id_user_id_pk" PRIMARY KEY("cookbook_id","user_id"),
	CONSTRAINT "cookbook_members_user_id_personal_unique" UNIQUE("user_id","personal"),
	CONSTRAINT "personal_or_active" CHECK ("meal_buddy"."cookbook_members"."personal" or "meal_buddy"."cookbook_members"."active")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_favorites" (
	"cookbook_id" "business_id" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" "business_id" NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	CONSTRAINT "recipe_favorites_user_id_recipe_id_pk" PRIMARY KEY("user_id","recipe_id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_tags" (
	"cookbook_id" "business_id" NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	"tag_id" "business_id" NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "recipe_tags_recipe_id_tag_id_pk" PRIMARY KEY("recipe_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipes" (
	"cookbook_id" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"created_by" "business_id",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source_url" text,
	"source_type" "recipe_source" DEFAULT 'manual' NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"servings" integer NOT NULL,
	"minutes" integer NOT NULL,
	"prep" integer,
	"cook" integer,
	"description" text,
	"html" text,
	CONSTRAINT "recipes_cookbook_id_id_unique" UNIQUE("cookbook_id","id"),
	CONSTRAINT "recipe_source_per_cookbook" UNIQUE("cookbook_id","source_url"),
	CONSTRAINT "recipe_source_url" CHECK (("meal_buddy"."recipes"."source_type" = 'url') = ("meal_buddy"."recipes"."source_url" is not null)),
	CONSTRAINT "positive_servings" CHECK ("meal_buddy"."recipes"."servings">0)
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_steps" (
	"recipe_id" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "recipe_steps_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."tags" (
	"cookbook_id" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"color" text NOT NULL,
	"position" integer,
	CONSTRAINT "tags_cookbook_id_id_unique" UNIQUE("cookbook_id","id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."ingredients" (
	"cookbook_id" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"normalized_name" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "ingredients_cookbook_id_id_unique" UNIQUE("cookbook_id","id"),
	CONSTRAINT "ingredients_cookbook_id_normalized_name_unique" UNIQUE("cookbook_id","normalized_name")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_ingredients" (
	"cookbook_id" "business_id" NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"ingredient_id" "business_id" NOT NULL,
	"name" text NOT NULL,
	"qty" double precision,
	"unit" text NOT NULL,
	CONSTRAINT "recipe_ingredients_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."media_cleanup" (
	"object_key" text PRIMARY KEY NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_imports" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"digest" text NOT NULL,
	"cookbook_id" "business_id" NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	CONSTRAINT "recipe_imports_digest_cookbook_id_pk" PRIMARY KEY("digest","cookbook_id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."media" (
	"cookbook_id" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"created_by" "business_id",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"object_key" text NOT NULL,
	"sha256" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	CONSTRAINT "media_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "media_cookbook_id_id_unique" UNIQUE("cookbook_id","id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_photos" (
	"cookbook_id" "business_id" NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"media_id" "business_id" NOT NULL,
	CONSTRAINT "recipe_photos_recipe_id_position_pk" PRIMARY KEY("recipe_id","position"),
	CONSTRAINT "recipe_photos_media_id_unique" UNIQUE("media_id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."recipe_shares" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"digest" text PRIMARY KEY NOT NULL,
	"cookbook_id" "business_id" NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	"created_by" "business_id" NOT NULL,
	CONSTRAINT "recipe_shares_cookbook_id_recipe_id_unique" UNIQUE("cookbook_id","recipe_id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."baskets" (
	"cookbook_id" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"created_by" "business_id",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	"servings" integer,
	"starts" text,
	"ends" text,
	CONSTRAINT "baskets_cookbook_id_id_unique" UNIQUE("cookbook_id","id")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."shopping_history" (
	"cookbook_id" "business_id" NOT NULL,
	"normalized_name" text NOT NULL,
	"usage_count" integer DEFAULT 1 NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "shopping_history_cookbook_id_normalized_name_pk" PRIMARY KEY("cookbook_id","normalized_name")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."basket_meals" (
	"cookbook_id" "business_id" NOT NULL,
	"basket_id" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"recipe_id" "business_id" NOT NULL,
	"portions" integer NOT NULL,
	"day" text,
	"slot" text,
	"position" integer NOT NULL,
	CONSTRAINT "basket_meals_basket_id_recipe_id_unique" UNIQUE("basket_id","recipe_id"),
	CONSTRAINT "positive_portions" CHECK ("meal_buddy"."basket_meals"."portions">0)
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."shopping_items" (
	"basket_id" "business_id" NOT NULL,
	"kind" text NOT NULL,
	"position" integer NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "shopping_items_basket_id_kind_position_pk" PRIMARY KEY("basket_id","kind","position"),
	CONSTRAINT "shopping_kind" CHECK ("meal_buddy"."shopping_items"."kind" in ('checked','shoppingOrder','manualItems'))
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."app_state" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"generation" "business_id" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "singleton" CHECK ("meal_buddy"."app_state"."singleton")
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."sync_changes" (
	"cookbook_id" "business_id" NOT NULL,
	"kind" text NOT NULL,
	"id" "business_id" NOT NULL,
	"created" bigint GENERATED BY DEFAULT AS IDENTITY (sequence name "meal_buddy"."sync_changes_created_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"revision" bigint NOT NULL,
	"deleted" boolean NOT NULL,
	CONSTRAINT "sync_changes_cookbook_id_id_pk" PRIMARY KEY("cookbook_id","id"),
	CONSTRAINT "change_kind" CHECK ("meal_buddy"."sync_changes"."kind" in ('recipes','baskets','tags'))
);
--> statement-breakpoint
CREATE TABLE "meal_buddy"."sync_operations" (
	"user_id" "business_id" NOT NULL,
	"cookbook_id" "business_id" NOT NULL,
	"token" "business_id" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fingerprint" text NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "sync_operations_user_id_cookbook_id_token_pk" PRIMARY KEY("user_id","cookbook_id","token")
);
--> statement-breakpoint
ALTER TABLE "meal_buddy"."user_identities" ADD CONSTRAINT "user_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "meal_buddy"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."user_permissions" ADD CONSTRAINT "user_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "meal_buddy"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."user_permissions" ADD CONSTRAINT "user_permissions_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "meal_buddy"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."cookbooks" ADD CONSTRAINT "cookbooks_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "meal_buddy"."users"("id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "meal_buddy"."cookbooks" ADD CONSTRAINT "cookbooks_id_owner_id_cookbook_members_cookbook_id_user_id_fk" FOREIGN KEY ("id","owner_id") REFERENCES "meal_buddy"."cookbook_members"("cookbook_id","user_id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "meal_buddy"."invitations" ADD CONSTRAINT "invitations_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."invitations" ADD CONSTRAINT "invitations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "meal_buddy"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."cookbook_members" ADD CONSTRAINT "cookbook_members_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."cookbook_members" ADD CONSTRAINT "cookbook_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "meal_buddy"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_favorites" ADD CONSTRAINT "recipe_favorites_cookbook_id_user_id_cookbook_members_cookbook_id_user_id_fk" FOREIGN KEY ("cookbook_id","user_id") REFERENCES "meal_buddy"."cookbook_members"("cookbook_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_favorites" ADD CONSTRAINT "recipe_favorites_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_tags" ADD CONSTRAINT "recipe_tags_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_tags" ADD CONSTRAINT "recipe_tags_cookbook_id_tag_id_tags_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","tag_id") REFERENCES "meal_buddy"."tags"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipes" ADD CONSTRAINT "recipes_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipes" ADD CONSTRAINT "recipes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "meal_buddy"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_steps" ADD CONSTRAINT "recipe_steps_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "meal_buddy"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."tags" ADD CONSTRAINT "tags_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."ingredients" ADD CONSTRAINT "ingredients_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_cookbook_id_ingredient_id_ingredients_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","ingredient_id") REFERENCES "meal_buddy"."ingredients"("cookbook_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_imports" ADD CONSTRAINT "recipe_imports_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."media" ADD CONSTRAINT "media_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."media" ADD CONSTRAINT "media_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "meal_buddy"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_photos" ADD CONSTRAINT "recipe_photos_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_photos" ADD CONSTRAINT "recipe_photos_cookbook_id_media_id_media_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","media_id") REFERENCES "meal_buddy"."media"("cookbook_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_shares" ADD CONSTRAINT "recipe_shares_cookbook_id_created_by_cookbook_members_cookbook_id_user_id_fk" FOREIGN KEY ("cookbook_id","created_by") REFERENCES "meal_buddy"."cookbook_members"("cookbook_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."recipe_shares" ADD CONSTRAINT "recipe_shares_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."baskets" ADD CONSTRAINT "baskets_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."baskets" ADD CONSTRAINT "baskets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "meal_buddy"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."shopping_history" ADD CONSTRAINT "shopping_history_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."basket_meals" ADD CONSTRAINT "basket_meals_cookbook_id_basket_id_baskets_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","basket_id") REFERENCES "meal_buddy"."baskets"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."basket_meals" ADD CONSTRAINT "basket_meals_cookbook_id_recipe_id_recipes_cookbook_id_id_fk" FOREIGN KEY ("cookbook_id","recipe_id") REFERENCES "meal_buddy"."recipes"("cookbook_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."shopping_items" ADD CONSTRAINT "shopping_items_basket_id_baskets_id_fk" FOREIGN KEY ("basket_id") REFERENCES "meal_buddy"."baskets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."sync_changes" ADD CONSTRAINT "sync_changes_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "meal_buddy"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_buddy"."sync_operations" ADD CONSTRAINT "sync_operations_cookbook_id_user_id_cookbook_members_cookbook_id_user_id_fk" FOREIGN KEY ("cookbook_id","user_id") REFERENCES "meal_buddy"."cookbook_members"("cookbook_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_book" ON "meal_buddy"."cookbook_members" USING btree ("user_id") WHERE "meal_buddy"."cookbook_members"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "unique_tag" ON "meal_buddy"."tags" USING btree ("cookbook_id",lower("name"));--> statement-breakpoint
CREATE INDEX "by_ingredient" ON "meal_buddy"."recipe_ingredients" USING btree ("ingredient_id");--> statement-breakpoint
CREATE INDEX "sync" ON "meal_buddy"."sync_changes" USING btree ("cookbook_id","revision");
--> statement-breakpoint
create view recipe_view as select r.cookbook_id,r.id,jsonb_strip_nulls(jsonb_build_object(
 'sourceUrl',r.source_url,'sourceType',r.source_type,'createdAt',r.created_at,'updatedAt',r.updated_at,'title',r.title,'category',category,'servings',servings,'minutes',minutes,'prepMinutes',prep,'cookMinutes',cook,'description',description,'descriptionHtml',html,
 'steps',coalesce((select string_agg(body,E'\n\n' order by position) from recipe_steps where recipe_id=r.id),''),
 'image',coalesce(images[1],''),'extraImages',coalesce(images[2:],array[]::text[]),
 'tagIds',array(select tag_id from recipe_tags where recipe_id=r.id order by position)))
 || jsonb_build_object('createdBy',r.created_by,'ingredients',coalesce((select jsonb_agg(jsonb_build_object('qty',qty,'unit',unit,'name',name) order by position) from recipe_ingredients where recipe_id=r.id),'[]')) as data
 from recipes r cross join lateral (select array(select m.object_key from recipe_photos p join media m on m.id=p.media_id where p.recipe_id=r.id order by p.position) images) a;
--> statement-breakpoint
create view basket_view as select b.cookbook_id,b.id,jsonb_strip_nulls(jsonb_build_object(
 'title',title,'defaultServings',servings,'start',starts,'end',ends,
 'manualItems',array(select value from shopping_items where basket_id=b.id and kind='manualItems' order by position),
 'checked',array(select value from shopping_items where basket_id=b.id and kind='checked' order by position),
 'shoppingOrder',array(select value from shopping_items where basket_id=b.id and kind='shoppingOrder' order by position),
 'meals',coalesce((select jsonb_agg(jsonb_build_object('id',id,'recipeId',recipe_id,'count',portions,'date',day,'slot',slot) order by position) from basket_meals where basket_id=b.id),'[]'))) as data from baskets b;
