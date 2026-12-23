import { describe, expect, it } from 'vitest';
import { SseParser } from '@/agent/sse';

describe('SseParser', () => {
  it('reads named events', () => {
    const parser = new SseParser();

    expect(parser.push('event: text\ndata: {"delta":"Hi"}\n\nevent: done\ndata: {}\n\n')).toEqual([
      { data: '{"delta":"Hi"}', event: 'text' },
      { data: '{}', event: 'done' },
    ]);
  });

  it('joins events split across chunks, even mid-line', () => {
    const parser = new SseParser();

    expect(parser.push('event: te')).toEqual([]);
    expect(parser.push('xt\ndata: {"del')).toEqual([]);
    expect(parser.push('ta":"Hi"}\n')).toEqual([]);
    expect(parser.push('\nevent: done\n')).toEqual([{ data: '{"delta":"Hi"}', event: 'text' }]);
  });

  it('accepts CRLF line endings, including a CRLF split between chunks', () => {
    const parser = new SseParser();

    expect(parser.push('event: text\r\ndata: a\r\n\r')).toEqual([]);
    expect(parser.push('\nevent: done\r\ndata: b\r\n\r\n')).toEqual([
      { data: 'a', event: 'text' },
      { data: 'b', event: 'done' },
    ]);
  });

  it('joins multi-line data, skips comments and events without data, and defaults the name', () => {
    const parser = new SseParser();

    expect(parser.push(': keep-alive\n\nevent: ping\n\ndata: one\ndata: two\nid: 7\n\n')).toEqual([
      { data: 'one\ntwo', event: 'message' },
    ]);
  });
});
