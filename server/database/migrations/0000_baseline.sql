-- The migration runner sets a transaction-local, private search_path.
create domain business_id as uuid check (value::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab]');
--> statement-breakpoint
CREATE TABLE "user_identities" (
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"user_id" "business_id" NOT NULL,
	CONSTRAINT "user_identities_provider_subject_pk" PRIMARY KEY("provider","subject"),
	CONSTRAINT "user_identities_provider_user_id_unique" UNIQUE("provider","user_id")
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"user_id" "business_id" NOT NULL,
	"permission" text NOT NULL,
	CONSTRAINT "permissions_user_id_permission_pk" PRIMARY KEY("user_id","permission")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" "business_id" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"confirmed" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "books" (
	"id" "business_id" PRIMARY KEY NOT NULL,
	"family" text NOT NULL,
	"manager" "business_id" NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL,
	"stamp" "business_id" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"digest" text PRIMARY KEY NOT NULL,
	"book" "business_id",
	"issuer" "business_id",
	"expires" timestamp with time zone NOT NULL,
	"reserved" "business_id",
	"allows_signup" boolean NOT NULL,
	"email" text,
	"legacy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "issuer_or_legacy" CHECK ("invitations"."issuer" is not null or ("invitations"."legacy" and "invitations"."book" is null))
);
--> statement-breakpoint
CREATE TABLE "members" (
	"book" "business_id" NOT NULL,
	"person" "business_id" NOT NULL,
	"personal" boolean NOT NULL,
	"active" boolean NOT NULL,
	"joined" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "members_book_person_pk" PRIMARY KEY("book","person"),
	CONSTRAINT "members_person_personal_unique" UNIQUE("person","personal"),
	CONSTRAINT "personal_or_active" CHECK ("members"."personal" or "members"."active")
);
--> statement-breakpoint
CREATE TABLE "favorites" (
	"book" "business_id" NOT NULL,
	"person" "business_id" NOT NULL,
	"recipe" "business_id" NOT NULL,
	CONSTRAINT "favorites_person_recipe_pk" PRIMARY KEY("person","recipe")
);
--> statement-breakpoint
CREATE TABLE "recipe_tags" (
	"book" "business_id" NOT NULL,
	"recipe" "business_id" NOT NULL,
	"tag" "business_id" NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "recipe_tags_recipe_tag_pk" PRIMARY KEY("recipe","tag")
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"book" "business_id",
	"id" "business_id" PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"servings" integer NOT NULL,
	"minutes" integer NOT NULL,
	"prep" integer,
	"cook" integer,
	"description" text,
	"html" text,
	CONSTRAINT "recipes_book_id_unique" UNIQUE("book","id"),
	CONSTRAINT "positive_servings" CHECK ("recipes"."servings">0)
);
--> statement-breakpoint
CREATE TABLE "steps" (
	"recipe" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "steps_recipe_position_pk" PRIMARY KEY("recipe","position")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"book" "business_id",
	"id" "business_id" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"position" integer,
	CONSTRAINT "tags_book_id_unique" UNIQUE("book","id")
);
--> statement-breakpoint
CREATE TABLE "ingredients" (
	"book" "business_id",
	"id" "business_id" PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "ingredients_book_id_unique" UNIQUE("book","id"),
	CONSTRAINT "ingredients_book_key_unique" UNIQUE("book","key")
);
--> statement-breakpoint
CREATE TABLE "lines" (
	"book" "business_id" NOT NULL,
	"recipe" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"ingredient" "business_id" NOT NULL,
	"name" text NOT NULL,
	"qty" double precision,
	"unit" text NOT NULL,
	CONSTRAINT "lines_recipe_position_pk" PRIMARY KEY("recipe","position")
);
--> statement-breakpoint
CREATE TABLE "cleanup" (
	"object_key" text PRIMARY KEY NOT NULL,
	"queued" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"digest" text NOT NULL,
	"book" "business_id" NOT NULL,
	"recipe" "business_id" NOT NULL,
	CONSTRAINT "imports_digest_book_pk" PRIMARY KEY("digest","book")
);
--> statement-breakpoint
CREATE TABLE "media" (
	"book" "business_id",
	"id" "business_id" PRIMARY KEY NOT NULL,
	"object_key" text NOT NULL,
	"sha256" text,
	CONSTRAINT "media_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "media_book_id_unique" UNIQUE("book","id")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"book" "business_id" NOT NULL,
	"recipe" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"media" "business_id" NOT NULL,
	CONSTRAINT "photos_recipe_position_pk" PRIMARY KEY("recipe","position"),
	CONSTRAINT "photos_media_unique" UNIQUE("media")
);
--> statement-breakpoint
CREATE TABLE "shares" (
	"digest" text PRIMARY KEY NOT NULL,
	"book" "business_id" NOT NULL,
	"recipe" "business_id" NOT NULL,
	"issuer" "business_id" NOT NULL,
	CONSTRAINT "shares_book_recipe_unique" UNIQUE("book","recipe")
);
--> statement-breakpoint
CREATE TABLE "baskets" (
	"book" "business_id",
	"id" "business_id" PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"servings" integer,
	"starts" text,
	"ends" text,
	CONSTRAINT "baskets_book_id_unique" UNIQUE("book","id")
);
--> statement-breakpoint
CREATE TABLE "history" (
	"book" "business_id" NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "history_book_position_pk" PRIMARY KEY("book","position")
);
--> statement-breakpoint
CREATE TABLE "meals" (
	"book" "business_id" NOT NULL,
	"basket" "business_id" NOT NULL,
	"id" "business_id" PRIMARY KEY NOT NULL,
	"recipe" "business_id" NOT NULL,
	"portions" integer NOT NULL,
	"day" text,
	"slot" text,
	"position" integer NOT NULL,
	CONSTRAINT "meals_basket_recipe_unique" UNIQUE("basket","recipe"),
	CONSTRAINT "positive_portions" CHECK ("meals"."portions">0)
);
--> statement-breakpoint
CREATE TABLE "shopping" (
	"basket" "business_id" NOT NULL,
	"kind" text NOT NULL,
	"position" integer NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "shopping_basket_kind_position_pk" PRIMARY KEY("basket","kind","position"),
	CONSTRAINT "shopping_kind" CHECK ("shopping"."kind" in ('checked','shoppingOrder','manualItems'))
);
--> statement-breakpoint
CREATE TABLE "changes" (
	"book" "business_id" NOT NULL,
	"kind" text NOT NULL,
	"id" "business_id" NOT NULL,
	"created" bigint GENERATED BY DEFAULT AS IDENTITY (sequence name "changes_created_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"revision" bigint NOT NULL,
	"deleted" boolean NOT NULL,
	CONSTRAINT "changes_book_id_pk" PRIMARY KEY("book","id"),
	CONSTRAINT "change_kind" CHECK ("changes"."kind" in ('recipes','baskets','tags'))
);
--> statement-breakpoint
CREATE TABLE "deployment" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"generation" "business_id" NOT NULL,
	"opened" boolean DEFAULT false NOT NULL,
	"first_write" timestamp with time zone,
	CONSTRAINT "singleton" CHECK ("deployment"."singleton")
);
--> statement-breakpoint
CREATE TABLE "fingerprints" (
	"name" text PRIMARY KEY NOT NULL,
	"hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mapping" (
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"legacy" text NOT NULL,
	"target" "business_id" NOT NULL,
	CONSTRAINT "mapping_source_kind_legacy_pk" PRIMARY KEY("source","kind","legacy"),
	CONSTRAINT "mapping_target_unique" UNIQUE("target")
);
--> statement-breakpoint
CREATE TABLE "operations" (
	"person" "business_id" NOT NULL,
	"book" "business_id" NOT NULL,
	"token" "business_id" NOT NULL,
	"fingerprint" text NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "operations_person_book_token_pk" PRIMARY KEY("person","book","token")
);
--> statement-breakpoint
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissions" ADD CONSTRAINT "permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_manager_users_id_fk" FOREIGN KEY ("manager") REFERENCES "users"("id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_id_manager_members_book_person_fk" FOREIGN KEY ("id","manager") REFERENCES "members"("book","person") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_issuer_users_id_fk" FOREIGN KEY ("issuer") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_reserved_users_id_fk" FOREIGN KEY ("reserved") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_person_users_id_fk" FOREIGN KEY ("person") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_book_person_members_book_person_fk" FOREIGN KEY ("book","person") REFERENCES "members"("book","person") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_tags" ADD CONSTRAINT "recipe_tags_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_tags" ADD CONSTRAINT "recipe_tags_book_tag_tags_book_id_fk" FOREIGN KEY ("book","tag") REFERENCES "tags"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_recipe_recipes_id_fk" FOREIGN KEY ("recipe") REFERENCES "recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lines" ADD CONSTRAINT "lines_book_ingredient_ingredients_book_id_fk" FOREIGN KEY ("book","ingredient") REFERENCES "ingredients"("book","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lines" ADD CONSTRAINT "lines_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_book_media_media_book_id_fk" FOREIGN KEY ("book","media") REFERENCES "media"("book","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_book_issuer_members_book_person_fk" FOREIGN KEY ("book","issuer") REFERENCES "members"("book","person") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baskets" ADD CONSTRAINT "baskets_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history" ADD CONSTRAINT "history_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_book_basket_baskets_book_id_fk" FOREIGN KEY ("book","basket") REFERENCES "baskets"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_book_recipe_recipes_book_id_fk" FOREIGN KEY ("book","recipe") REFERENCES "recipes"("book","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping" ADD CONSTRAINT "shopping_basket_baskets_id_fk" FOREIGN KEY ("basket") REFERENCES "baskets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changes" ADD CONSTRAINT "changes_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_book_person_members_book_person_fk" FOREIGN KEY ("book","person") REFERENCES "members"("book","person") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_book" ON "members" USING btree ("person") WHERE "members"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "unique_tag" ON "tags" USING btree ("book",lower("name"));--> statement-breakpoint
CREATE INDEX "by_ingredient" ON "lines" USING btree ("ingredient");--> statement-breakpoint
CREATE INDEX "sync" ON "changes" USING btree ("book","revision");
--> statement-breakpoint
-- Reconstruct the existing HTTP DTOs from ordered relational rows.
create view recipe_view as select r.book,r.id,jsonb_strip_nulls(jsonb_build_object(
 'title',r.title,'category',category,'servings',servings,'minutes',minutes,'prepMinutes',prep,'cookMinutes',cook,'description',description,'descriptionHtml',html,
 'steps',coalesce((select string_agg(body,E'\n\n' order by position) from steps where recipe=r.id),''),
 'image',coalesce(images[1],''),'extraImages',coalesce(images[2:],array[]::text[]),
 'tagIds',array(select tag from recipe_tags where recipe=r.id order by position)))
 || jsonb_build_object('ingredients',coalesce((select jsonb_agg(jsonb_build_object('qty',qty,'unit',unit,'name',name) order by position) from lines where recipe=r.id),'[]')) as data
 from recipes r cross join lateral (select array(select m.object_key from photos p join media m on m.id=p.media where p.recipe=r.id order by p.position) images) a;
--> statement-breakpoint
create view basket_view as select b.book,b.id,jsonb_strip_nulls(jsonb_build_object(
 'title',title,'defaultServings',servings,'start',starts,'end',ends,
 'manualItems',array(select value from shopping where basket=b.id and kind='manualItems' order by position),
 'checked',array(select value from shopping where basket=b.id and kind='checked' order by position),
 'shoppingOrder',array(select value from shopping where basket=b.id and kind='shoppingOrder' order by position),
 'meals',coalesce((select jsonb_agg(jsonb_build_object('id',id,'recipeId',recipe,'count',portions,'date',day,'slot',slot) order by position) from meals where basket=b.id),'[]'))) as data from baskets b;
