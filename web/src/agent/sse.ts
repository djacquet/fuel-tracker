export interface SseMessage {
  data: string;
  /** The event name, or "message" when the server gave none. */
  event: string;
}

/** Splits a server-sent event stream into messages. A chunk may end anywhere, even inside a line. */
export class SseParser {
  private buffer = '';

  /** Adds the next chunk of text and returns the messages it completes. */
  push(chunk: string): SseMessage[] {
    this.buffer += chunk;
    // A \r at the very end may be the first half of a \r\n, so it waits for the next chunk.
    const end = this.buffer.endsWith('\r') ? this.buffer.length - 1 : this.buffer.length;
    const blocks = this.buffer.slice(0, end).replace(/\r\n?/g, '\n').split('\n\n');
    this.buffer = (blocks.pop() ?? '') + this.buffer.slice(end);
    return blocks.flatMap((block) => {
      const message = parseBlock(block);
      return message ? [message] : [];
    });
  }
}

function parseBlock(block: string): SseMessage | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) {
      continue;
    }

    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') {
      event = value;
    } else if (field === 'data') {
      data.push(value);
    }
  }

  return data.length > 0 ? { data: data.join('\n'), event } : null;
}
