import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { DEFAULT_MUAVIN_SUGGESTIONS } from '../../data/profile';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';
import { MuavinMarkdown } from './MuavinMarkdown';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function MuavinWidget() {
  const { portfolio } = usePortfolio();
  const { settings } = portfolio;
  const { reducedMotion } = useDeviceCapabilities();

  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content: settings.muavinWelcomeMessage,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestedQuestions =
    Array.isArray(settings.muavinSuggestedQuestions) && settings.muavinSuggestedQuestions.length > 0
      ? settings.muavinSuggestedQuestions
      : DEFAULT_MUAVIN_SUGGESTIONS;

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [{ id: 'welcome', role: 'assistant', content: settings.muavinWelcomeMessage }];
      }
      return prev;
    });
  }, [settings.muavinWelcomeMessage]);

  useEffect(() => {
    if (open) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      window.setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open, messages, sending]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!settings.muavinEnabled) {
    return null;
  }

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
        }),
      });

      const rawText = await res.text();
      let data: { ok?: boolean; reply?: unknown; error?: unknown } = {};
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object') {
            data = parsed as { ok?: boolean; reply?: unknown; error?: unknown };
          }
        } catch {
          data = {};
        }
      }

      const replyText = typeof data.reply === 'string' ? data.reply.trim() : '';
      if (res.ok && replyText.length > 0) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: replyText,
          },
        ]);
      } else {
        const errText = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
        setErrorMsg(
          errText || 'Muavin AI could not answer right now. Please try again shortly.',
        );
      }
    } catch {
      setErrorMsg('Network error reaching Muavin AI. Please check your connection.');
    } finally {
      setSending(false);
    }
  };

  const handleClear = () => {
    setErrorMsg(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: settings.muavinWelcomeMessage,
      },
    ]);
  };

  return (
    <div className="no-print fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40 flex flex-col items-end">
      <AnimatePresence>
        {open && (
          <motion.section
            id="muavin-chat"
            role="dialog"
            aria-label="Muavin AI Assistant"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="mb-3 flex h-[min(570px,calc(100dvh-8rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border-accent)] bg-[var(--bg-base)] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-accent)] bg-[var(--accent-primary)]/15 text-[var(--accent-ink)]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate font-display text-sm font-semibold text-[var(--text-primary)]">
                    Muavin AI
                  </h2>
                  <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                    Portfolio Assistant · English
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleClear}
                  title="Clear conversation"
                  aria-label="Clear chat"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Minimize Muavin AI"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        isUser
                          ? 'whitespace-pre-wrap bg-[var(--accent-primary)] text-[var(--accent-on-primary)] font-medium'
                          : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      {isUser ? msg.content : <MuavinMarkdown content={msg.content} />}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--accent-ink)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Thinking...</span>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-200">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Persistent Suggested Questions Bar (always visible & scrollable, preserves history) */}
            <div
              aria-label="Quick suggested questions"
              className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-3 py-2"
            >
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                Quick Questions
              </p>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => sendMessage(q)}
                    className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--accent-ink)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={800}
                placeholder="Ask a question about Ateeq’s portfolio..."
                className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-secondary)]/65 focus:border-[var(--accent-ink)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || input.trim().length === 0}
                aria-label="Send message to Muavin AI"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={() => {
          setHasOpened(true);
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-controls={open ? 'muavin-chat' : undefined}
        aria-label={open ? 'Close Muavin AI assistant' : 'Open Muavin AI assistant'}
        whileHover={reducedMotion ? undefined : { scale: 1.08 }}
        whileTap={reducedMotion ? undefined : { scale: 0.87, rotate: 7 }}
        className="relative grid h-[76px] w-[76px] shrink-0 place-items-center rounded-[26px] border border-cyan-300/55 bg-[#10253a] shadow-[0_8px_30px_#0891b259] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-500"
      >
        {!hasOpened && !open && (
          <motion.span
            aria-hidden="true"
            initial={reducedMotion ? false : { opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: reducedMotion ? 0 : 0.7 }}
            className="pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-2xl rounded-br-sm border border-[var(--border-accent)] bg-[var(--bg-surface)] px-3 py-2 font-display text-xs font-semibold text-[var(--text-primary)] shadow-lg"
          >
            Hi! I’m Muavin 👋
          </motion.span>
        )}
        {open ? (
          <X className="h-7 w-7 text-cyan-100" aria-hidden="true" />
        ) : (
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={reducedMotion
              ? { rotate: 0, y: 0 }
              : { rotate: [0, -15, 10, 0], y: [0, -8, -4, 0] }}
            transition={reducedMotion
              ? { duration: 0 }
              : { duration: 1.1, delay: 0.6, repeat: Infinity, repeatDelay: 3.3, ease: 'easeInOut' }}
            className="relative block h-14 w-16"
          >
            <span className="absolute left-[31px] top-1 h-3 w-0.5 rounded-full bg-cyan-200" />
            <span className="absolute left-7 top-0 h-2 w-2 rounded-full bg-teal-200 shadow-[0_0_9px_#5eead4]" />
            <span className="absolute left-1 top-[25px] h-4 w-3 rounded-md bg-cyan-400" />
            <span className="absolute right-1 top-[25px] h-4 w-3 rounded-md bg-cyan-400" />
            <span className="absolute inset-x-2 bottom-1 top-3 grid place-items-center rounded-[15px] border border-white/70 bg-gradient-to-b from-white via-cyan-100 to-sky-300 shadow-[0_3px_0_#1688ac]">
              <span className="relative h-6 w-9 rounded-[9px] bg-[#112a44] shadow-inner">
                <span className="absolute inset-x-[7px] top-[6px] flex justify-between">
                  <motion.span
                    initial={false}
                    animate={reducedMotion ? { scaleY: 1 } : { scaleY: [1, 0.12, 0.12, 1] }}
                    transition={reducedMotion
                      ? { duration: 0 }
                      : { duration: 0.36, delay: 0.87, repeat: Infinity, repeatDelay: 4.04, times: [0, 0.25, 0.65, 1] }}
                    className="h-[7px] w-[4px] rounded-full bg-cyan-200 shadow-[0_0_6px_#67e8f9]"
                  />
                  <span className="h-[7px] w-[4px] rounded-full bg-cyan-200 shadow-[0_0_6px_#67e8f9]" />
                </span>
                <span className="absolute bottom-[4px] left-[14px] h-1 w-2 rounded-b-full border-b border-cyan-200" />
              </span>
            </span>
          </motion.span>
        )}
      </motion.button>
    </div>
  );
}
