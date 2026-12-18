'use client';

import {
  type ChatAnswer,
  type ChatErrorCode,
  chatErrorCode,
  type ChatEvent,
  chatEventReader,
} from '@tekmadev/abar-shared/chat';
import type { TagCode } from '@tekmadev/abar-shared/constants';
import { useEffect, useRef, useState } from 'react';

import { track } from '@/lib/analytics/client';

/**
 * One conversation with the menu chat: its questions, and each answer as it comes in. Kept for
 * as long as the page is open, so closing the sheet to look at the menu loses nothing.
 */

export interface ChatTurn {
  readonly id: number;
  readonly question: string;
  /** The words so far. The answer, once it is here, replaces them. */
  readonly words: string;
  readonly answer: ChatAnswer | null;
  readonly error: ChatErrorCode | null;
}

export interface MenuChat {
  readonly turns: readonly ChatTurn[];
  /** Saved on the guest's account; known from the first answer on. */
  readonly preferences: readonly TagCode[];
  readonly waiting: boolean;
  /** No more questions in this conversation: a new one can start. */
  readonly full: boolean;
  readonly ask: (question: string, from: 'suggestion' | 'typed') => void;
  /** Asks the last question again, after an error. */
  readonly retry: () => void;
  readonly startNew: () => void;
}

interface Conversation {
  sessionId: string | null;
  questionsLeft: number | null;
  preferences: readonly TagCode[];
  turns: readonly ChatTurn[];
}

const NEW: Conversation = { sessionId: null, questionsLeft: null, preferences: [], turns: [] };

/** Sends a question and gives each event of the answer, in order. Always ends in one of the last two. */
async function send(
  slug: string,
  body: { sessionId: string | null; message: string },
  signal: AbortSignal,
  onEvent: (event: ChatEvent) => void,
): Promise<void> {
  const response = await fetch(`/r/${encodeURIComponent(slug)}/ask`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || response.body === null) {
    onEvent({ type: 'error', code: chatErrorCode(await response.json().catch(() => null)) });
    return;
  }
  const read = chatEventReader();
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    for (const event of read(done ? '\n\n' : decoder.decode(value, { stream: true }))) {
      onEvent(event);
      if (event.type === 'answer' || event.type === 'error') return;
    }
    if (done) break;
  }
  // The connection ended before the answer did.
  onEvent({ type: 'error', code: 'unavailable' });
}

export function useMenuChat(slug: string): MenuChat {
  const [conversation, setConversation] = useState<Conversation>(NEW);
  const running = useRef<AbortController | null>(null);
  const nextId = useRef(1);

  useEffect(
    () => () => {
      running.current?.abort();
    },
    [],
  );

  const { turns, sessionId, questionsLeft, preferences } = conversation;
  const last = turns.at(-1);
  const waiting = last?.answer === null && last.error === null;

  const start = (question: string, earlier: readonly ChatTurn[]) => {
    const id = nextId.current++;
    const stop = new AbortController();
    running.current?.abort();
    running.current = stop;
    const update = (change: (now: Conversation) => Conversation) => {
      if (running.current === stop) setConversation(change);
    };
    const change = (fields: Partial<ChatTurn>) => {
      update((now) => ({
        ...now,
        turns: now.turns.map((turn) => (turn.id === id ? { ...turn, ...fields } : turn)),
      }));
    };
    const finish = (answer: ChatAnswer | null, error: ChatErrorCode | null) => {
      change({ answer, error });
      track('menu_chat_answered', {
        restaurant: slug,
        outcome: answer?.outcome ?? error ?? 'unavailable',
        dishes: answer?.dishes.length ?? 0,
      });
    };

    setConversation((now) => ({
      ...now,
      turns: [...earlier, { id, question, words: '', answer: null, error: null }],
    }));
    const onEvent = (event: ChatEvent) => {
      switch (event.type) {
        case 'start':
          update((now) => ({
            sessionId: event.sessionId,
            questionsLeft: event.questionsLeft,
            preferences: event.preferences,
            // Another conversation than the one on screen (it was a day old, or the guest has
            // signed out since): what they said in that one no longer counts, so it goes.
            turns:
              sessionId === null || sessionId === event.sessionId
                ? now.turns
                : now.turns.filter((turn) => turn.id === id),
          }));
          break;
        case 'text':
          update((now) => ({
            ...now,
            turns: now.turns.map((turn) =>
              turn.id === id ? { ...turn, words: turn.words + event.text } : turn,
            ),
          }));
          break;
        case 'answer':
          finish(event.answer, null);
          break;
        case 'error':
          finish(null, event.code);
          break;
      }
    };
    void send(slug, { sessionId, message: question }, stop.signal, onEvent).catch(() => {
      if (!stop.signal.aborted) onEvent({ type: 'error', code: 'unavailable' });
    });
  };

  return {
    turns,
    preferences,
    waiting,
    full: !waiting && (questionsLeft === 0 || last?.error === 'session_full'),
    ask: (question, from) => {
      const message = question.replace(/\s+/g, ' ').trim();
      if (message === '' || waiting) return;
      track('menu_chat_asked', { restaurant: slug, from, number: turns.length + 1 });
      start(message, turns);
    },
    retry: () => {
      if (last === undefined || waiting) return;
      start(last.question, turns.slice(0, -1));
    },
    startNew: () => {
      running.current?.abort();
      running.current = null;
      setConversation(NEW);
    },
  };
}
