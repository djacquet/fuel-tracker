import { SparklesIcon } from 'lucide-react';
import { lazy, Suspense, useState, type JSX } from 'react';
import { useAgentChat } from '@/agent/useAgentChat';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

/** Loaded on first open, so pages don't carry the markdown renderer and every chart up front. */
const ChatPanel = lazy(async () => ({ default: (await import('@/agent/ChatPanel')).ChatPanel }));

/** The Ask button in the page header, and the chat sheet it opens. */
export function AskButton(): JSX.Element | null {
  const chat = useAgentChat();
  const [open, setOpen] = useState(false);

  if (!chat) {
    return null;
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline">
          <SparklesIcon aria-hidden />
          Ask
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full! gap-0 sm:max-w-lg!">
        <Suspense
          fallback={
            <div role="status" aria-label="Loading" className="p-4">
              <SheetTitle className="sr-only">Ask</SheetTitle>
              <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
            </div>
          }
        >
          <ChatPanel chat={chat} />
        </Suspense>
      </SheetContent>
    </Sheet>
  );
}
