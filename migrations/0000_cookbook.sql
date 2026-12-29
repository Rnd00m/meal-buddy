CREATE SCHEMA "cookbook";
--> statement-breakpoint
CREATE TABLE "cookbook"."baskets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"space" uuid NOT NULL,
	"title" text NOT NULL,
	"default_servings" integer,
	"start" text,
	"end" text
);
--> statement-breakpoint
CREATE TABLE "cookbook"."changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space" uuid NOT NULL,
	"revision" bigint NOT NULL,
	"kind" text NOT NULL,
	"deleted" boolean NOT NULL,
	"created" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cookbook"."favorites" (
	"recipe_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "favorites_user_id_recipe_id_pk" PRIMARY KEY("user_id","recipe_id")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."shopping_history" (
	"space" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "shopping_history_space_position_pk" PRIMARY KEY("space","position")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."ingredients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"space" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "ingredients_space_key_unique" UNIQUE("space","key"),
	CONSTRAINT "ingredients_space_id_unique" UNIQUE("space","id")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."recipe_ingredients" (
	"space" uuid NOT NULL,
	"recipe_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"qty" double precision,
	CONSTRAINT "recipe_ingredients_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."manual_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"basket_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "manual_items_basket_id_name_unique" UNIQUE("basket_id","name")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."meals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"basket_id" uuid NOT NULL,
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"count" integer NOT NULL,
	"date" text,
	"slot" text,
	CONSTRAINT "meals_basket_id_recipe_id_unique" UNIQUE("basket_id","recipe_id")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."memberships" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"space" uuid NOT NULL,
	"owner" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cookbook"."recipe_photos" (
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"path" text NOT NULL,
	CONSTRAINT "recipe_photos_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."recipe_tags" (
	"recipe_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "recipe_tags_recipe_id_tag_id_pk" PRIMARY KEY("recipe_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."recipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"space" uuid NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"description_html" text,
	"servings" integer NOT NULL,
	"minutes" integer NOT NULL,
	"prep_minutes" integer,
	"cook_minutes" integer,
	CONSTRAINT "recipes_space_id_unique" UNIQUE("space","id")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."shopping_states" (
	"basket_id" uuid NOT NULL,
	"key" text NOT NULL,
	"position" integer,
	"checked_position" integer,
	CONSTRAINT "shopping_states_basket_id_key_pk" PRIMARY KEY("basket_id","key")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."spaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family" text NOT NULL,
	"revision" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cookbook"."recipe_steps" (
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "recipe_steps_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "cookbook"."tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"space" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"position" integer
);
--> statement-breakpoint
CREATE TABLE "cookbook"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cookbook"."baskets" ADD CONSTRAINT "baskets_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."changes" ADD CONSTRAINT "changes_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."favorites" ADD CONSTRAINT "favorites_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "cookbook"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."favorites" ADD CONSTRAINT "favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cookbook"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."shopping_history" ADD CONSTRAINT "shopping_history_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."ingredients" ADD CONSTRAINT "ingredients_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_space_recipe_id_recipes_space_id_fk" FOREIGN KEY ("space","recipe_id") REFERENCES "cookbook"."recipes"("space","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_space_ingredient_id_ingredients_space_id_fk" FOREIGN KEY ("space","ingredient_id") REFERENCES "cookbook"."ingredients"("space","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."manual_items" ADD CONSTRAINT "manual_items_basket_id_baskets_id_fk" FOREIGN KEY ("basket_id") REFERENCES "cookbook"."baskets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."meals" ADD CONSTRAINT "meals_basket_id_baskets_id_fk" FOREIGN KEY ("basket_id") REFERENCES "cookbook"."baskets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."meals" ADD CONSTRAINT "meals_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "cookbook"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cookbook"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."memberships" ADD CONSTRAINT "memberships_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_photos" ADD CONSTRAINT "recipe_photos_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "cookbook"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_tags" ADD CONSTRAINT "recipe_tags_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "cookbook"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_tags" ADD CONSTRAINT "recipe_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "cookbook"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipes" ADD CONSTRAINT "recipes_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."shopping_states" ADD CONSTRAINT "shopping_states_basket_id_baskets_id_fk" FOREIGN KEY ("basket_id") REFERENCES "cookbook"."baskets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."recipe_steps" ADD CONSTRAINT "recipe_steps_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "cookbook"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook"."tags" ADD CONSTRAINT "tags_space_spaces_id_fk" FOREIGN KEY ("space") REFERENCES "cookbook"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "changes_space_revision_index" ON "cookbook"."changes" USING btree ("space","revision");--> statement-breakpoint
CREATE INDEX "recipe_ingredients_space_ingredient_id_index" ON "cookbook"."recipe_ingredients" USING btree ("space","ingredient_id");