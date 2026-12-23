import { LoaderCircleIcon } from 'lucide-react';
import { useEffect, useRef, useState, type JSX } from 'react';
import Markdown from 'react-markdown';
import { AgentChart } from '@/agent/AgentChart';
import type { AgentChatValue, ChatTurn } from '@/agent/AgentChatContext';
import { maxQuestionLength } from '@/agent/askAgent';
import { useAuth } from '@/auth/useAuth';
import { Button } from '@/components/ui/button';
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';

const starters = [
  'How much did I spend on fuel in the last 12 months?',
  'How has my MPG changed over time?',
  'Which station has had the cheapest gas?',
  'Does paying more per gallon get me better MPG?',
];

/** The model is asked for light markdown; anything else, such as links, images and raw HTML, shows as plain text. */
const allowedElements = ['br', 'code', 'em', 'li', 'ol', 'p', 'strong', 'ul'];

/** The chat inside the Ask sheet. */
export function ChatPanel({ chat }: { chat: AgentChatValue }): JSX.Element {
  const { user } = useAuth();
  const [draft, setDraft] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const { isBusy, remaining, turns } = chat;

  useEffect(() => {
    const element = scroller.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [turns]);

  function submit(question: string): void {
    if (isBusy || question.trim() === '') {
      return;
    }

    chat.ask(question);
    setDraft('');
  }

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle>{user?.isAnonymous ? 'Ask about the demo garage' : 'Ask about your fuel'}</SheetTitle>
        <SheetDescription>Claude answers from this garage's fill-ups. Answers can be wrong; check the numbers that matter.</SheetDescription>
      </SheetHeader>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-4">
        {turns.length === 0 ? (
          <div className="grid gap-3">
            <p className="text-muted-foreground">Try one of these, or ask your own:</p>
            <ul className="grid gap-2">
              {starters.map((starter) => (
                <li key={starter}>
                  <Button
                    variant="outline"
                    className="h-auto w-full justify-start py-2 text-left whitespace-normal"
                    onClick={() => submit(starter)}
                  >
                    {starter}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol aria-label="Conversation" className="grid gap-6">
            {turns.map((turn) => (
              <Turn key={turn.id} turn={turn} />
            ))}
          </ol>
        )}
      </div>
      <form
        className="grid gap-2 border-t p-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit(draft);
        }}
      >
        <Textarea
          aria-label="Question"
          className="max-h-40"
          maxLength={maxQuestionLength}
          placeholder="Ask about your fill-ups, prices or MPG"
          rows={2}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit(draft);
            }
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {remaining !== null && `${remaining} ${remaining === 1 ? 'question' : 'questions'} left today`}
          </p>
          <div className="flex gap-2">
            {turns.length > 0 && !isBusy && (
              <Button type="button" size="sm" variant="ghost" onClick={chat.clear}>
                New conversation
              </Button>
            )}
            {isBusy ? (
              <Button type="button" size="sm" variant="outline" onClick={chat.stop}>
                Stop
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={draft.trim() === ''}>
                Ask
              </Button>
            )}
          </div>
        </div>
      </form>
    </>
  );
}

function Turn({ turn }: { turn: ChatTurn }): JSX.Element {
  const isWorking = turn.state === 'streaming' && (turn.status !== null || turn.answer === '');

  return (
    <li className="grid gap-3">
      <p className="ml-auto max-w-[85%] rounded-lg bg-muted px-3 py-2 whitespace-pre-wrap">{turn.question}</p>
      {turn.answer !== '' && (
        <div className="grid gap-2 leading-relaxed [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
          <Markdown allowedElements={allowedElements} skipHtml unwrapDisallowed>
            {turn.answer}
          </Markdown>
        </div>
      )}
      {isWorking && (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <LoaderCircleIcon aria-hidden className="size-4 animate-spin" />
          {turn.status ?? 'Thinking'}…
        </p>
      )}
      {turn.charts.map((spec, index) => (
        <AgentChart key={index} spec={spec} />
      ))}
      {turn.state === 'stopped' && <p className="text-xs text-muted-foreground">Stopped.</p>}
      {turn.error && (
        <p role="alert" className="text-destructive">
          {turn.error}
        </p>
      )}
    </li>
  );
}
