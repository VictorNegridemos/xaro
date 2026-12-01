CREATE TABLE "entity_text_tags" (
	"entity_id" integer NOT NULL,
	"field" text NOT NULL,
	"text_hash" text NOT NULL,
	"tagger" text NOT NULL,
	"lang" text NOT NULL,
	"tokens" jsonb NOT NULL,
	"tagged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entity_text_tags_entity_id_field_pk" PRIMARY KEY("entity_id","field"),
	CONSTRAINT "entity_text_tags_field_format" CHECK (field ~ '^(summary|body|name|alias:[0-9]{1,2}|attr:[a-z0-9_]{1,63})$'),
	CONSTRAINT "entity_text_tags_hash_format" CHECK (text_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "entity_text_tags_tagger" CHECK (char_length(tagger) BETWEEN 1 AND 200),
	CONSTRAINT "entity_text_tags_lang" CHECK (lang IN ('bg', 'en', 'mixed', 'none')),
	CONSTRAINT "entity_text_tags_tokens_object" CHECK (jsonb_typeof(tokens) = 'object')
);
--> statement-breakpoint
CREATE TABLE "tag_lexicon" (
	"lang" text NOT NULL,
	"kind" text NOT NULL,
	"term" text NOT NULL,
	"upos" text,
	"lemma" text,
	"n_tokens" integer DEFAULT 0 NOT NULL,
	"n_entries" integer DEFAULT 0 NOT NULL,
	"verb_seen" boolean DEFAULT false NOT NULL,
	"lower_seen" boolean DEFAULT false NOT NULL,
	"participle" boolean DEFAULT false NOT NULL,
	"built_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tag_lexicon_lang_kind_term_pk" PRIMARY KEY("lang","kind","term"),
	CONSTRAINT "tag_lexicon_lang" CHECK (lang IN ('bg', 'en', '*')),
	CONSTRAINT "tag_lexicon_kind" CHECK (kind IN ('form', 'lemma', 'meta')),
	CONSTRAINT "tag_lexicon_term" CHECK (char_length(term) BETWEEN 1 AND 200),
	CONSTRAINT "tag_lexicon_upos" CHECK (upos IS NULL OR upos IN ('ADJ', 'ADP', 'ADV', 'AUX', 'CCONJ', 'DET', 'INTJ', 'NOUN', 'NUM', 'PART', 'PRON', 'PROPN', 'PUNCT', 'SCONJ', 'SYM', 'VERB', 'X')),
	CONSTRAINT "tag_lexicon_counts" CHECK (n_tokens >= 0 AND n_entries >= 0)
);
--> statement-breakpoint
ALTER TABLE "entity_text_tags" ADD CONSTRAINT "entity_text_tags_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;