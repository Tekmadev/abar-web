import { assertEquals } from 'jsr:@std/assert@1';
import { readQuestion } from './words.ts';

const needsIn = (question: string) => {
  const { diets, avoid } = readQuestion(question);
  return [...diets, ...avoid];
};

Deno.test('"soy" is an allergen in English, and "I am" in Spanish', () => {
  const read: [string, string[]][] = [
    ['¿Qué platos son sin gluten? Soy celíaco.', ['gluten_free', 'gluten']],
    ['Soy vegana', ['vegan']],
    ['Soy muy alérgica a los cacahuetes', ['peanut']],
    ['Soy celiaco, what can I eat?', ['gluten_free']],
    ['¿Algo sin soy?', ['soy']],
    ['Soy alérgico a la soya', ['soy']],
    ['Is there soy in this?', ['soy']],
    ["I'm soy intolerant", ['soy']],
    ['soy free please', ['soy']],
    ['Any soy vegan dishes?', ['vegan', 'soy']],
  ];
  for (const [question, needs] of read) assertEquals([question, needsIn(question)], [question, needs]);
});

Deno.test('what to avoid, in French and Spanish', () => {
  const read: [string, string[]][] = [
    ["Je suis allergique aux arachides et au lait d'amande", ['peanut', 'dairy', 'tree_nut']],
    ['Quelque chose sans noix ?', ['peanut', 'tree_nut']],
    ['Mon fils est allergique aux œufs', ['egg']],
    ['Tengo alergia a los mariscos', ['shellfish']],
    ['Algo sin leche, por favor', ['dairy']],
    // Asking for it is not avoiding it.
    ['Avez-vous du poisson ?', []],
    ['Quiero un café con leche', []],
  ];
  for (const [question, needs] of read) assertEquals([question, needsIn(question)], [question, needs]);
});

Deno.test('an allergy is one in the languages most like English too', () => {
  for (
    const question of [
      "I'm allergic to nuts",
      'Soy celíaco',
      'Soy alérgica a los frutos secos',
      'Tengo alergia al huevo',
      'Je suis cœliaque',
      'Je suis allergique aux noix',
      'Sono celiaca',
      'Sono allergico alle noci',
    ]
  ) {
    assertEquals([question, readQuestion(question).allergy], [question, true]);
  }
  for (const question of ['Que me recomiendas?', "What's popular?", 'Was ist gut?']) {
    assertEquals([question, readQuestion(question).allergy], [question, false]);
  }
});

Deno.test('which dishes to choose, or about certain ones', () => {
  const kind = (question: string) => {
    const { choosing, refersTo, theDish } = readQuestion(question);
    return choosing ? 'choosing' : refersTo ?? (theDish.length > 0 ? 'described' : 'neither');
  };
  const read: [string, string][] = [
    ['What can I have with a nut allergy?', 'choosing'],
    ['what should i stay away from', 'choosing'],
    ["What's gluten free?", 'choosing'],
    ['Which desserts are vegan?', 'choosing'],
    ['Do you have anything without nuts in it?', 'choosing'],
    ["What's your most popular dish?", 'choosing'],
    ["What's the best pizza without dairy?", 'choosing'],
    ['Does it have gluten?', 'it'],
    ['Can I have that with a nut allergy?', 'it'],
    ["What's in it?", 'it'],
    ['And that one, is it vegan?', 'it'],
    ['Do any of those have nuts?', 'them'],
    ['Are they vegan?', 'them'],
    ['Which of them has egg?', 'them'],
    ['Is the chicken halal?', 'described'],
    ['Are there nuts in the cake?', 'described'],
    ['What about the soup, any dairy?', 'described'],
    ['Are all the bowls vegan?', 'described'],
    ['Is this restaurant halal?', 'neither'],
    ['Is it possible to order vegan?', 'neither'],
    ['vegan please', 'neither'],
  ];
  for (const [question, expected] of read) assertEquals([question, kind(question)], [question, expected]);
});
