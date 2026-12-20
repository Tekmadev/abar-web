import { ALLERGEN_CODES, DIET_CODES } from '@tekmadev/abar-shared';
import { z } from 'zod';

/**
 * What Claude is asked to answer with, for every request about a menu. One shape for both questions
 * (first the outline, then the dishes), because Claude's cache of the files is lost when the shape
 * changes. The API makes sure of the shape; the lengths and the sense of it are checked in merge.ts.
 * An answer that was read is kept in the database and read again: `Answer` takes its own result.
 */

/** An enum, whatever capitals it comes in. Anything else is dropped from the list it is in. */
const oneOf = <const T extends readonly string[]>(values: T) =>
  z
    .array(z.string())
    .transform((list) =>
      list
        .map((item) => item.toLowerCase())
        .filter((item): item is T[number] => (values as readonly string[]).includes(item)),
    );

export const UNSURE = ['name', 'description', 'price', 'sizes', 'choices', 'tags'] as const;
export const MARKS = ['popular', 'chef_pick', 'new', 'mild', 'medium', 'hot'] as const;
const HOW = ['contains', 'may_contain', 'free_of'] as const;

const ReadChoice = z.object({
  name: z.string(),
  at_least: z.int().catch(0),
  at_most: z.int().catch(0),
  options: z.array(z.object({ name: z.string(), extra: z.string() })),
});
export type ReadChoice = z.infer<typeof ReadChoice>;

const ReadDish = z.object({
  name: z.string(),
  description: z.string(),
  price: z.string(),
  sizes: z.array(z.object({ name: z.string(), price: z.string() })),
  choices: z.array(ReadChoice),
  diets: oneOf(DIET_CODES),
  allergens: z
    .array(z.object({ code: z.string(), how: z.string(), printed: z.boolean() }))
    .transform((list) =>
      list.flatMap(({ printed, ...said }) => {
        const code = ALLERGEN_CODES.find((known) => known === said.code.toLowerCase());
        const how = HOW.find((known) => known === said.how.toLowerCase());
        return code === undefined || how === undefined ? [] : [{ code, how, printed }];
      }),
    ),
  marks: oneOf(MARKS),
  portion: z.string(),
  pairing: z.string(),
  unsure: oneOf(UNSURE),
});
export type ReadDish = z.infer<typeof ReadDish>;

const OutlineSection = z.object({
  menu: z.string(),
  name: z.string(),
  description: z.string(),
  pages: z.array(z.int()),
  dishes: z.int().min(0).catch(0),
});
export type OutlineSection = z.infer<typeof OutlineSection>;

export const Answer = z.object({
  is_menu: z.boolean(),
  outline: z.array(OutlineSection),
  sections: z.array(
    z.object({ number: z.int(), choices_for_all: z.array(ReadChoice), dishes: z.array(ReadDish) }),
  ),
  notes: z.array(z.string()),
});
export type Answer = z.infer<typeof Answer>;

// The same, in the JSON Schema that the API holds Claude to. Everything is required, because an
// optional field or a null makes the answer's grammar much bigger: nothing is '' or [].

const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const list = (items: unknown) => ({ type: 'array', items });
const words = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const string = { type: 'string' };
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };

const choices = list({ $ref: '#/$defs/choice' });

export const ANSWER_SCHEMA = {
  ...object({
    is_menu: boolean,
    outline: list(
      object({
        menu: string,
        name: string,
        description: string,
        pages: list(integer),
        dishes: integer,
      }),
    ),
    sections: list(
      object({ number: integer, choices_for_all: choices, dishes: list({ $ref: '#/$defs/dish' }) }),
    ),
    notes: list(string),
  }),
  $defs: {
    choice: object({
      name: string,
      at_least: integer,
      at_most: integer,
      options: list(object({ name: string, extra: string })),
    }),
    dish: object({
      name: string,
      description: string,
      price: string,
      sizes: list(object({ name: string, price: string })),
      choices,
      diets: list(words(DIET_CODES)),
      allergens: list(object({ code: words(ALLERGEN_CODES), how: words(HOW), printed: boolean })),
      marks: list(words(MARKS)),
      portion: string,
      pairing: string,
      unsure: list(words(UNSURE)),
    }),
  },
};
