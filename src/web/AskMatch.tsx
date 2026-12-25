import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from './api';
import { MicIcon, SendIcon, SparkIcon } from './icons';

interface AskMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  source?: 'data' | 'llm' | 'refusal';
}

interface SpeechResultLike {
  transcript: string;
}

interface SpeechEventLike {
  results: ArrayLike<ArrayLike<SpeechResultLike>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current score?',
  'Who is winning?',
  'Who leads the leaderboard?',
  'How many sixes have been hit?',
  'Who is bowling?',
];

const SOURCE_LABEL: Record<NonNullable<AskMessage['source']>, string> = {
  data: 'From stored data',
  llm: 'AI · grounded in data',
  refusal: 'Not in stored data',
};

interface AskMatchProps {
  matchId: string;
}

export function AskMatch({ matchId }: AskMatchProps) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported] = useState(() => getSpeechCtor() !== null);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (q.length < 2 || busy) return;
    setError(null);
    setBusy(true);
    setQuestion('');
    const userMessage: AskMessage = { id: nextId.current++, role: 'user', text: q };
    setMessages((prev) => [...prev, userMessage]);
    try {
      const res = await api.ask(matchId, q);
      const assistantMessage: AskMessage = { id: nextId.current++, role: 'assistant', text: res.answer, source: res.source };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Ask the Match is unavailable right now. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };

  const toggleVoice = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Type your question instead.');
      return;
    }
    setError(null);
    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const results = event.results;
        const last = results[results.length - 1];
        const transcript = last && last[0] ? last[0].transcript : '';
        if (transcript) {
          setQuestion(transcript);
          setError(null);
          inputRef.current?.focus();
        }
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setError('Voice input did not work. Check microphone permission or type instead.');
        }
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setError('Voice input could not start. Check microphone permission or type instead.');
    }
  };

  return (
    <section className="panel ask-panel" aria-labelledby="ask-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Chat with the scorecard</span>
          <h2 id="ask-title" className="panel-title">Ask the match</h2>
        </div>
        <span className="ask-ai-badge"><SparkIcon width={14} height={14} /> Grounded</span>
      </div>

      <div className="ask-list" ref={listRef} aria-live="polite" aria-label="Ask the Match conversation">
        {messages.length === 0 && !busy ? (
          <div className="ask-intro">
            <span className="ask-intro-icon" aria-hidden="true"><SparkIcon width={24} height={24} /></span>
            <p className="ask-intro-title">Ask about this match</p>
            <p className="ask-intro-copy">I answer from stored deliveries only. If the data does not hold the answer, I will say so.</p>
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={`ask-message ask-${message.role}`}>
              <div className="ask-bubble">
                <p>{message.text}</p>
                {message.source && (
                  <span className={`ask-source ask-source-${message.source}`}>{SOURCE_LABEL[message.source]}</span>
                )}
              </div>
            </div>
          ))
        )}
        {busy && (
          <div className="ask-message ask-assistant">
            <div className="ask-bubble ask-thinking" aria-label="Finding the answer in match data">
              <span /><span /><span />
            </div>
          </div>
        )}
      </div>

      <div className="ask-suggestions" aria-label="Suggested questions">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="suggestion-chip"
            disabled={busy}
            onClick={() => void ask(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>

      {error && <div className="inline-error" role="alert">{error}</div>}

      <form className="ask-form" onSubmit={onSubmit}>
        <label htmlFor="ask-input" className="sr-only">Ask a question about this match</label>
        <div className="ask-input-row">
          <input
            id="ask-input"
            ref={inputRef}
            className="text-input ask-input"
            type="text"
            maxLength={500}
            placeholder={listening ? 'Listening… speak your question' : 'Ask about the score, a player, an over…'}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            autoComplete="off"
          />
          {voiceSupported && (
            <button
              type="button"
              className={`icon-button mic-button ${listening ? 'is-listening' : ''}`}
              aria-label={listening ? 'Stop voice input' : 'Ask with your voice'}
              aria-pressed={listening}
              title={listening ? 'Stop listening' : 'Ask with your voice'}
              onClick={toggleVoice}
              disabled={busy}
            >
              <MicIcon width={18} height={18} />
            </button>
          )}
          <button type="submit" className="button button-primary ask-send" disabled={busy || question.trim().length < 2}>
            <SendIcon width={16} height={16} />
            Ask
          </button>
        </div>
      </form>
      <p className="ask-note">No outside stats. No guesses. Only this match&apos;s stored data.</p>
    </section>
  );
}
