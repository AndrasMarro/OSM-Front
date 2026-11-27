import { describe, expect, it } from 'vitest';
import { parseRoom } from './lobby';

describe('parseRoom', () => {
  it('takes a bare code or the code inside a link', () => {
    expect(parseRoom(' 0i6l90 ')).toBe('0i6l90');
    expect(parseRoom('https://andrasmarro.github.io/OSM-Front/#room=0i6l90')).toBe('0i6l90');
    expect(parseRoom('https://x.y/?net=p2p#room=ab_c-12')).toBe('ab_c-12');
  });
  it('refuses what is not a room', () => {
    expect(parseRoom('')).toBeNull();
    expect(parseRoom('ab')).toBeNull();
    expect(parseRoom('a b c d')).toBeNull();
    expect(parseRoom('https://x.y/#room=<script>')).toBeNull();
  });
});
