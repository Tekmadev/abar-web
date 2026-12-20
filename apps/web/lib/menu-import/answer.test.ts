import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { answer, dish } from '@/test/menu-import-fixture';

import { Answer, ANSWER_SCHEMA } from './answer';

type Schema = Record<string, unknown>;

/** Every schema inside this one, itself included. */
function* within(schema: unknown): Generator<Schema> {
  if (typeof schema !== 'object' || schema === null) return;
  if (!Array.isArray(schema)) yield schema as Schema;
  for (const value of Object.values(schema)) yield* within(value);
}

/** The fields of each object, at any depth, as "sections.dishes.name". */
function fields(schema: Schema, defs: Schema, at = ''): string[] {
  const ref = schema.$ref;
  if (typeof ref === 'string') return fields(defs[ref.split('/').at(-1) ?? ''] as Schema, defs, at);
  if (schema.type === 'array') return fields(schema.items as Schema, defs, at);
  return Object.entries((schema.properties ?? {}) as Schema).flatMap(([name, value]) => [
    `${at}${name}`,
    ...fields(value as Schema, defs, `${at}${name}.`),
  ]);
}

describe('the shape of an answer', () => {
  it('is one the API takes: every field required, nothing else allowed, no lengths', () => {
    for (const schema of within(ANSWER_SCHEMA)) {
      if (schema.type === 'object') {
        expect(schema.additionalProperties).toBe(false);
        expect(schema.required).toEqual(Object.keys(schema.properties as Schema));
      }
      expect(Object.keys(schema)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(min|max)(Length|Items|imum)$/)]),
      );
    }
  });

  it('has the fields that the code reads', () => {
    const ours = z.toJSONSchema(Answer, { io: 'input', unrepresentable: 'any' }) as Schema;
    const asked = fields(ANSWER_SCHEMA, ANSWER_SCHEMA.$defs).sort();
    expect(fields(ours, (ours.$defs ?? {}) as Schema).sort()).toEqual(asked);
    expect(asked).toContain('sections.dishes.allergens.printed');
  });
});

describe('an answer', () => {
  it('may have other capitals, and what is on no list is left out', () => {
    const read = Answer.parse(
      answer({
        sections: [
          {
            number: 1,
            choices_for_all: [],
            dishes: [
              {
                ...dish('Curry', '14'),
                diets: ['Vegan', 'keto'] as never,
                marks: ['HOT'] as never,
                unsure: ['Price', 'colour'] as never,
                allergens: [
                  { code: 'Tree_Nut', how: 'Contains', printed: true },
                  { code: 'love', how: 'contains', printed: true },
                  { code: 'egg', how: 'maybe', printed: true },
                ] as never,
              },
            ],
          },
        ],
      }),
    );
    expect(read.sections[0]?.dishes[0]).toMatchObject({
      diets: ['vegan'],
      marks: ['hot'],
      unsure: ['price'],
      allergens: [{ code: 'tree_nut', how: 'contains', printed: true }],
    });
    // It is kept in the database, and read again when the next server goes on.
    expect(Answer.parse(JSON.parse(JSON.stringify(read)))).toEqual(read);
  });
});
