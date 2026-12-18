import { extensions, validateSelection, type Attachment } from '../core/chatFiles';
import { shieldFetch } from '../core/clientShieldSession';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookmarkPlus, Paperclip, Download,
  Check,
  Copy,
  FileText,
  Globe,
  Orbit,
  Pin,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Terminal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  BridgeChatMessage,
  ChatInteractionMode,
  EarthUplinkState,
  MitekSubagentState,
  ShadowVmOsState,
} from '../types/mitekBridge';
import { createDefaultSystemAccounts } from '../core/mitekShadowOsEngine';
import { sanitizeMarkdownUrl } from '../core/safeMarkdownUrl';

interface AnastazjaChatPanelProps {
  messages: BridgeChatMessage[];
  vmOs?: ShadowVmOsState;
  subagent?: MitekSubagentState;
  earthUplink?: EarthUplinkState;
  sending: boolean;
  busyAction: string | null;
  onSend: (text: string, mode?: ChatInteractionMode, files?: File[]) => Promise<boolean>;
  onClear: () => void;
  onTogglePin: (messageId: string) => Promise<boolean>;
  onAiAccountAction: (payload: {
    kind: 'note' | 'switch' | 'sync_memory' | 'inspect';
    targetAccount?: 'anastazja_ai' | 'mateusz';
    content?: string;
  }) => Promise<boolean>;
  onProjectInSphere: (input: string) => Promise<boolean>;
  onPulseEarth: () => Promise<boolean>;
  onNavigateTab?: (tab: 'os' | 'chat' | 'earth' | 'solar' | 'vpn' | 'logs') => void;
}

type ChatFilter = 'all' | 'actions' | 'pinned' | 'ai_account';
type ChatMode = ChatInteractionMode;
type AccountFileKey =
  | '/home/anastazja_ai/memory.log'
  | '/home/anastazja_ai/pinned-notes.md'
  | '/home/anastazja_ai/profile.conf'
  | '/home/anastazja_ai/sphere-context.json';

const CHAT_MODES: { id: ChatMode; label: string; hint: string }[] = [
  { id: 'free', label: 'Swobodna rozmowa', hint: 'Pełna swoboda rozmowy i dowolnych poleceń (wiedza, raporty tematyczne, kod, analiza, sterowanie Anastazja_Os).' },
  { id: 'subagent', label: 'Subagent AI Studio', hint: 'Steruj bezpośrednio projektem i subagentem Anastazja_Os.' },
  { id: 'sphere', label: 'Sfera S² + 0D', hint: 'Rzutuj myśli i zapytania na sferę oraz punkt 0D (Δt = 0).' },
  { id: 'account', label: 'Konto AI / Powłoka', hint: 'Praca systemu na koncie anastazja_ai (UID 1100).' },
  { id: 'earth', label: 'Łącze Ziemi', hint: 'Internet + kanał Elektryczno-Binarny na całej planecie.' },
];

const MODE_QUICK_PROMPTS: Record<ChatMode, string[]> = {
  free: [
    'Cześć Anastazja! Jak działa teraz sfera, konto anastazja_ai i połączenie Ziemi?',
    'Pełny raport systemu',
    'Opowiedz ciekawy fakt o kosmosie i rezonansie',
  ],
  subagent: [
    'Status subagenta Anastazja_Os',
    'Struktura projektu AI Studio',
    'Wykonaj cykl autonomii',
  ],
  sphere: [
    'Status sfery i punktu 0D',
    'Wykonaj projekcję sferyczną: synchronizacja całej sfery bez odcinka i bez czasu',
    'cat /etc/anastazja/spherical-ai.conf',
  ],
  account: [
    'Status konta AI anastazja_ai',
    'ls /home/anastazja_ai',
    'accounts',
    'whoami',
  ],
  earth: [
    'Podłącz całą Ziemię przez internet i elektrycznobinarne cały czas',
    'Status połączenia Ziemi i pokrycia',
    'Impuls Ziemi keep-alive',
  ],
};

const SLASH_COMMANDS: { slash: string; label: string; command: string }[] = [
  { slash: '/sfera', label: 'Raport sfery S² i punktu 0D', command: 'Status sfery i punktu 0D' },
  { slash: '/konto', label: 'Sprawdź konto systemowe anastazja_ai', command: 'Status konta AI anastazja_ai' },
  { slash: '/ziemia', label: 'Podłącz całą Ziemię (Internet + Elektryczno-Binarny)', command: 'Podłącz całą Ziemię przez internet i elektrycznobinarne cały czas' },
  { slash: '/subagent', label: 'Status subagenta AI Studio', command: 'Status subagenta Anastazja_Os' },
  { slash: '/os', label: 'Pełny raport systemu Anastazja_Os', command: 'Pełny raport systemu' },
  { slash: '/solar', label: 'Wykonaj patrol Tarczy Solar', command: 'Wykonaj patrol Tarczy Solar' },
  { slash: '/pliki', label: 'Lista plików w /home/anastazja_ai', command: 'ls /home/anastazja_ai' },
];

const ACCOUNT_FILE_TABS: { path: AccountFileKey; label: string }[] = [
  { path: '/home/anastazja_ai/memory.log', label: 'memory.log' },
  { path: '/home/anastazja_ai/pinned-notes.md', label: 'pinned-notes.md' },
  { path: '/home/anastazja_ai/profile.conf', label: 'profile.conf' },
  { path: '/home/anastazja_ai/sphere-context.json', label: 'sphere-context.json' },
];

export const AnastazjaChatPanel: React.FC<AnastazjaChatPanelProps> = ({
  messages,
  vmOs,
  subagent,
  earthUplink,
  sending,
  busyAction,
  onSend,
  onClear,
  onTogglePin,
  onAiAccountAction,
  onProjectInSphere,
  onPulseEarth,
  onNavigateTab,
}) => {
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  function selectFiles(list: FileList | null) {
    if (!list?.length || sending || reading) return;
    try {
      const next = [...files, ...Array.from(list)];
      validateSelection(next);
      setFiles(next);
      setFileError('');
    } catch (error) { setFileError((error as Error).message); }
  }
  async function download(file: Attachment) {
    try {
      const response = await shieldFetch('/api/chat/files/' + encodeURIComponent(file.id));
      if (!response.ok) throw Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setFileError('');
    } catch { setFileError('Nie można pobrać pliku. Sprawdź sesję i dostępność załącznika.'); }
  }
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [mode, setMode] = useState<ChatMode>('free');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyCursor, setHistoryCursor] = useState<number | null>(null);
  const [selectedFile, setSelectedFile] = useState<AccountFileKey>('/home/anastazja_ai/memory.log');
  const [noteInput, setNoteInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const accounts = useMemo(
    () => (vmOs?.accounts && vmOs.accounts.length > 0 ? vmOs.accounts : createDefaultSystemAccounts()),
    [vmOs?.accounts],
  );
  const aiAccount = useMemo(
    () => accounts.find((a) => a.username === 'anastazja_ai') ?? accounts[1] ?? accounts[0],
    [accounts],
  );
  const activeShellAccount = vmOs?.activeAccountUsername ?? 'mateusz';

  const selectedFileContent = useMemo(() => {
    const entry = vmOs?.filesystem?.find((f) => f.path === selectedFile);
    if (entry?.content) return entry.content;
    return `Plik ${selectedFile} jest aktywny na koncie anastazja_ai (UID 1100).`;
  }, [vmOs?.filesystem, selectedFile]);

  const pinnedCount = useMemo(() => messages.filter((m) => m.pinned).length, [messages]);
  const actionsCount = useMemo(
    () => messages.filter((m) => (m.actions && m.actions.length > 0) || (m.suggestedActions && m.suggestedActions.length > 0)).length,
    [messages],
  );
  const aiAccountMsgsCount = useMemo(
    () => messages.filter((m) => m.accountUsed === 'anastazja_ai' || m.role === 'subagent').length,
    [messages],
  );

  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (filter === 'pinned' && !m.pinned) return false;
      if (
        filter === 'actions' &&
        !(m.actions && m.actions.length > 0) &&
        !(m.suggestedActions && m.suggestedActions.length > 0)
      ) {
        return false;
      }
      if (filter === 'ai_account' && m.accountUsed !== 'anastazja_ai' && m.role !== 'subagent') {
        return false;
      }
      if (!q) return true;
      return (
        m.content.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.accountUsed?.toLowerCase().includes(q) ?? false) ||
        (m.actions?.some((a) => a.action.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [messages, filter, searchQuery]);

  const operatorHistory = useMemo(
    () => messages.filter((m) => m.role === 'operator').map((m) => m.content),
    [messages],
  );

  const matchingSlashCommands = useMemo(() => {
    const trimmed = input.trim().toLowerCase();
    if (!trimmed.startsWith('/')) return [];
    return SLASH_COMMANDS.filter(
      (cmd) => cmd.slash.startsWith(trimmed) || cmd.label.toLowerCase().includes(trimmed.slice(1)),
    );
  }, [input]);

  const lastMessageId = visibleMessages[visibleMessages.length - 1]?.id ?? '';

  useEffect(() => {
    if (searchQuery.trim() || filter !== 'all') return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [lastMessageId, visibleMessages.length, sending, searchQuery, filter]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if (sending || reading) return;
    if (files.length) {
      setReading(true);
      setFileError('');
      try {
        if (await onSend(trimmed || 'Odczytaj załączniki', mode, files)) {
          setFiles([]);
          setInput('');
          setHistoryCursor(null);
        }
      } catch { setFileError('Nie udało się odczytać załącznika.'); }
      finally { setReading(false); }
      return;
    }
    if (!trimmed) return;
    const matchedSlash = SLASH_COMMANDS.find((c) => c.slash === trimmed.toLowerCase());
    const finalText = matchedSlash ? matchedSlash.command : trimmed;
    setInput('');
    setHistoryCursor(null);
    const ok = await onSend(finalText, mode);
    if (!ok) {
      setInput(trimmed);
    }
  };

  const handleSaveAiNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = noteInput.trim();
    if (!clean || busyAction) return;
    setNoteInput('');
    setSelectedFile('/home/anastazja_ai/pinned-notes.md');
    await onAiAccountAction({ kind: 'note', content: clean });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const sphere = vmOs?.sphericalAi;
  const quickPrompts = MODE_QUICK_PROMPTS[mode];
  const currentModeInfo = CHAT_MODES.find((m) => m.id === mode) ?? CHAT_MODES[0];

  return (
    <div className="mx-auto grid w-full max-w-[1680px] grid-cols-1 gap-4 lg:h-full lg:grid-cols-12">
      {/* Left Interactive Sidebar: System AI Account, Live Context & Message Filters */}
      <aside className="flex flex-col gap-4 rounded-lg border border-violet-900/45 bg-[#100b1d] p-4 lg:col-span-4 lg:overflow-y-auto">
        {/* AI OS Account Block */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-violet-400 shrink-0" />
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Konto systemowe SI: {aiAccount?.username ?? 'anastazja_ai'}
              </h2>
            </div>
            <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
              Aktywne · UID {aiAccount?.uid ?? 1100}
            </span>
          </div>

          <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
            {aiAccount?.homeDir ?? '/home/anastazja_ai'} · {aiAccount?.shell ?? '/bin/anastazja-sh'} · operacje: {aiAccount?.actionsAsAccountCount ?? 1} · notatki: {aiAccount?.notesCount ?? 1}
          </p>

          {aiAccount?.lastActionSummary && (
            <p className="mt-2 border-t border-violet-900/35 pt-2 text-xs text-slate-300">
              Ostatnia akcja: <span className="text-violet-200">{aiAccount.lastActionSummary}</span>
            </p>
          )}

          {/* Switch Active Shell Session Between Operator and AI Account */}
          <div className="mt-3">
            <div className="text-[11px] text-slate-400 mb-1.5">Aktywna powłoka systemowa</div>
            <div className="grid grid-cols-2 gap-1.5 rounded-md bg-[#07050f] p-1 border border-violet-900/40">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onAiAccountAction({ kind: 'switch', targetAccount: 'anastazja_ai' });
                }}
                className={`min-h-[38px] cursor-pointer rounded px-2.5 py-1.5 font-mono text-xs font-medium whitespace-nowrap transition-colors ${
                  activeShellAccount === 'anastazja_ai'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-violet-100'
                }`}
              >
                anastazja_ai (1100)
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onAiAccountAction({ kind: 'switch', targetAccount: 'mateusz' });
                }}
                className={`min-h-[38px] cursor-pointer rounded px-2.5 py-1.5 font-mono text-xs font-medium whitespace-nowrap transition-colors ${
                  activeShellAccount === 'mateusz'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-violet-100'
                }`}
              >
                mateusz (1000)
              </button>
            </div>
          </div>

          {/* Interactive VFS Account Files */}
          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-1 border-b border-violet-900/40 pb-2">
              {ACCOUNT_FILE_TABS.map((tab) => {
                const active = selectedFile === tab.path;
                return (
                  <button
                    key={tab.path}
                    type="button"
                    onClick={() => setSelectedFile(tab.path)}
                    className={`cursor-pointer rounded px-2 py-1 font-mono text-[11px] whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#1a1230] text-violet-200 border border-violet-600/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <pre className="mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap break-words rounded border border-violet-900/40 bg-[#07050f] p-2.5 font-mono text-[11px] leading-relaxed text-slate-300">
              {selectedFileContent}
            </pre>
          </div>

          {/* Save Note as AI Account + Memory Sync */}
          <form onSubmit={handleSaveAiNote} className="mt-2.5 flex gap-1.5">
            <input
              type="text"
              aria-label="Notatka do pamięci konta anastazja_ai"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Zapisz wpis w /home/anastazja_ai…"
              className="min-w-0 flex-1 rounded border border-violet-900/50 bg-[#07050f] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!noteInput.trim() || Boolean(busyAction)}
              className="min-h-[36px] cursor-pointer rounded border border-violet-600/60 bg-[#17112a] px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600 hover:text-white whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              Zapisz
            </button>
          </form>

          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => {
                void onAiAccountAction({ kind: 'sync_memory' });
              }}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded border border-violet-900/55 bg-[#0a0715] px-2.5 py-1.5 text-xs text-slate-300 hover:border-violet-500/70 hover:text-violet-100 whitespace-nowrap"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Synchronizuj pamięć SI</span>
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                void onSend('Status konta AI anastazja_ai');
              }}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded border border-violet-900/55 bg-[#0a0715] px-2.5 py-1.5 text-xs text-slate-300 hover:border-violet-500/70 hover:text-violet-100 whitespace-nowrap"
            >
              <Terminal className="h-3 w-3" />
              <span>Raport konta</span>
            </button>
          </div>
        </div>

        {/* Live S^2 Sphere & Earth Dual-Carrier Context */}
        <div className="border-t border-violet-900/40 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Orbit className="h-4 w-4 text-violet-400 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-200">Kontekst Sfery S² + Ziemi</h3>
            </div>
            <span className="font-mono text-[11px] text-violet-300 tabular-nums">
              {(sphere?.coherencePct ?? 99.4).toFixed(1)}% · Δt=0
            </span>
          </div>

          <div className="mt-2 space-y-1.5 text-xs text-slate-400">
            <div>
              Węzeł dominujący:{' '}
              <span className="font-medium text-slate-200">
                {sphere?.lastProjection?.dominantNodeLabel ?? 'Zintegrowana SI A100'}
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
              Subagent: {subagent?.vmSubagentName ?? 'Anastazja_Os'} · {subagent?.status === 'CONNECTED_AND_ACTIVE' ? 'PODŁĄCZONY' : 'GOTOWY'}
            </div>
          </div>

          {sphere?.nodes && sphere.nodes.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {sphere.nodes.slice(0, 4).map((node) => (
                <button
                  key={node.id}
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onProjectInSphere(`Fokus sferyczny z czatu: ${node.label}`);
                  }}
                  className="cursor-pointer rounded border border-violet-900/50 bg-[#0a0715] px-2 py-1 text-[11px] text-slate-300 hover:border-violet-500/70 hover:text-violet-200 whitespace-nowrap"
                >
                  {node.label} ({node.resonancePct.toFixed(0)}%)
                </button>
              ))}
            </div>
          )}

          {/* Live Earth Uplink Quick Bridge */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-violet-900/35 pt-2.5 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-slate-200">
                <Globe className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                <span className="font-medium">Ziemia: {(earthUplink?.globalCoveragePct ?? 100).toFixed(1)}%</span>
              </div>
              <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                Internet + Elektryczno-Binarny · cykl #{earthUplink?.keepAliveCycles ?? 1}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onPulseEarth();
                }}
                className="min-h-[34px] cursor-pointer rounded border border-violet-900/55 bg-[#0a0715] px-2.5 py-1 text-[11px] text-slate-200 hover:border-violet-500/70 whitespace-nowrap"
              >
                Keep-Alive
              </button>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('earth')}
                  className="min-h-[34px] cursor-pointer rounded border border-sky-700/60 bg-sky-950/30 px-2.5 py-1 text-[11px] text-sky-200 hover:bg-sky-900/50 whitespace-nowrap"
                >
                  Mapa Ziemi
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Message Filters */}
        <div className="border-t border-violet-900/40 pt-3.5">
          <div className="mb-2 text-xs font-semibold text-slate-300">Filtry rozmowy</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'all', label: `Wszystkie (${messages.length})` },
                { id: 'actions', label: `Z akcjami (${actionsCount})` },
                { id: 'pinned', label: `Przypięte (${pinnedCount})` },
                { id: 'ai_account', label: `anastazja_ai (${aiAccountMsgsCount})` },
              ] as { id: ChatFilter; label: string }[]
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`min-h-[38px] cursor-pointer rounded border px-2.5 py-1.5 text-left font-mono text-[11px] whitespace-nowrap transition-colors ${
                    active
                      ? 'border-violet-500/70 bg-[#1a1230] text-violet-100'
                      : 'border-violet-900/40 bg-[#0a0715] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Interactive Chat Workspace */}
      <section
        aria-label="Interaktywny moduł czatu Anastazja_Os"
        className="flex h-[78dvh] min-h-[540px] flex-col rounded-lg border border-violet-900/45 bg-[#100b1d] lg:col-span-8 lg:h-full lg:min-h-0"
      >
        {/* Chat Workspace Header & Mode Bar */}
        <div className="border-b border-violet-900/40 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-100 sm:text-base">
                Czat Operacyjny i Konwersacyjny Anastazja_Os
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400 tabular-nums">
                <span>Konto SI: anastazja_ai (UID 1100)</span>
                <span aria-hidden="true">·</span>
                <span>Algorytm Sferyczny S² + Punkt 0D</span>
                <span aria-hidden="true">·</span>
                <span>{messages.length} wpisów</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex w-44 items-center sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="search"
                  aria-label="Szukaj w historii czatu"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Szukaj w czacie…"
                  className="w-full rounded-md border border-violet-900/50 bg-[#07050f] py-1.5 pl-8 pr-7 text-xs text-slate-200 placeholder:text-slate-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Wyczyść wyszukiwanie"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 cursor-pointer text-slate-500 hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={Boolean(busyAction) || sending}
                onClick={onClear}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border border-violet-900/55 bg-[#0a0715] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-violet-600/70 hover:text-violet-100 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Wyczyść czat</span>
              </button>
            </div>
          </div>

          {/* Interactive Mode Switcher */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {CHAT_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`min-h-[34px] cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'border-violet-500/70 bg-violet-600 text-white'
                      : 'border-violet-900/45 bg-[#0a0715] text-slate-400 hover:text-violet-100'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
            <span className="ml-1 hidden text-xs text-slate-400 xl:inline">{currentModeInfo.hint}</span>
          </div>
        </div>

        {/* Message Feed */}
        <div
          ref={scrollRef}
          className="min-h-[260px] flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
          aria-live="polite"
        >
          {visibleMessages.length === 0 ? (
            <div className="rounded-md border border-violet-900/40 bg-[#0a0715] p-6 text-center text-xs text-slate-400">
              {searchQuery || filter !== 'all'
                ? 'Brak wiadomości spełniających wybrane kryteria filtra.'
                : 'Rozpocznij rozmowę lub użyj polecenia z konta anastazja_ai.'}
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isOperator = msg.role === 'operator';
              const cardClass = isOperator
                ? 'ml-auto max-w-[88%] border-violet-700/55 bg-violet-950/45 text-slate-100'
                : 'mr-auto max-w-[94%] border-violet-900/45 bg-[#140e24] text-slate-200';
              const senderColor = isOperator ? 'text-fuchsia-200' : 'text-violet-300';
              const displaySender = isOperator ? msg.senderName : 'Anastazja_Os · Zintegrowana SI';

              return (
                <article
                  key={msg.id}
                  data-participant={isOperator ? 'operator' : 'anastazja_os'}
                  className={`rounded-md border px-4 py-3 text-sm ${cardClass}`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className={`font-semibold ${senderColor}`}>{displaySender}</span>
                      {!isOperator && (
                        <span className="font-mono text-[11px] text-slate-400">
                          · uid=1100({msg.accountUsed ?? 'anastazja_ai'})
                        </span>
                      )}
                      {msg.pinned && (
                        <span className="font-mono text-[11px] text-amber-300">· Przypięta</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="font-mono tabular-nums">
                        {new Date(msg.ts).toLocaleTimeString('pl-PL', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <button
                        type="button"
                        title={msg.pinned ? 'Odepnij wiadomość' : 'Przypnij wiadomość'}
                        aria-label={msg.pinned ? 'Odepnij wiadomość' : 'Przypnij wiadomość'}
                        onClick={() => {
                          void onTogglePin(msg.id);
                        }}
                        className={`inline-flex cursor-pointer items-center ${
                          msg.pinned ? 'text-amber-300' : 'text-slate-500 hover:text-violet-200'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Zapisz w pamięci konta anastazja_ai"
                        aria-label="Zapisz treść w pamięci konta anastazja_ai"
                        onClick={() => {
                          setSelectedFile('/home/anastazja_ai/pinned-notes.md');
                          void onAiAccountAction({
                            kind: 'note',
                            content: msg.content.replace(/\s+/g, ' ').slice(0, 260),
                          });
                        }}
                        className="inline-flex cursor-pointer items-center text-slate-500 hover:text-violet-200"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Kopiuj treść"
                        aria-label="Kopiuj treść wiadomości"
                        onClick={() => {
                          void handleCopy(msg.id, msg.content);
                        }}
                        className="inline-flex cursor-pointer items-center text-slate-500 hover:text-violet-200"
                      >
                        {copiedId === msg.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {isOperator && !msg.attachments?.length && (
                        <button
                          type="button"
                          title="Wyślij ponownie"
                          aria-label="Wyślij polecenie ponownie"
                          disabled={sending}
                          onClick={() => {
                            void onSend(msg.content);
                          }}
                          className="inline-flex cursor-pointer items-center text-slate-500 hover:text-violet-300 disabled:opacity-40"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-w-none break-words text-sm leading-relaxed text-slate-200 [&_blockquote]:my-1.5 [&_blockquote]:rounded [&_blockquote]:border [&_blockquote]:border-violet-900/45 [&_blockquote]:bg-[#0a0715] [&_blockquote]:px-3 [&_blockquote]:py-2 [&_blockquote]:text-slate-300 [&_code]:font-mono [&_code]:text-violet-300 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_strong]:font-semibold [&_strong]:text-slate-100 [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5">
                    {msg.documentExcerpt ? <div className="whitespace-pre-wrap">{msg.content}</div> : <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      urlTransform={sanitizeMarkdownUrl}
                      components={{
                        a: ({ href, children }) => {
                          const safeHref = href ? sanitizeMarkdownUrl(href) : '';
                          if (!safeHref) {
                            return <span className="text-slate-400">{children}</span>;
                          }
                          return (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="text-violet-300 underline decoration-violet-500/50 hover:text-violet-200"
                            >
                              {children}
                            </a>
                          );
                        },
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>}
                    {msg.attachments?.map(file => (
                      <button key={file.id} type="button" onClick={() => void download(file)}
                        title={'Pobierz ' + file.name}
                        className="mt-2 flex max-w-full items-center gap-2 rounded-md border border-violet-700/60 bg-violet-950/40 px-2 py-1.5 text-xs text-violet-200 hover:bg-violet-900/50">
                        <Download size={14} className="shrink-0" /><span className="truncate">{file.name}</span>
                        <span className="shrink-0 text-slate-400">{Math.ceil(file.size / 1024)} KB</span>
                      </button>
                    ))}
                  </div>

                  {/* Inline Spherical S^2 + 0D Snapshot Telemetry */}
                  {!isOperator && msg.sphericalSnapshot && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-violet-900/35 pt-2 font-mono text-[11px] text-slate-400 tabular-nums">
                      <span>
                        Projekcja #{msg.sphericalSnapshot.totalProjections} · {msg.sphericalSnapshot.dominantNodeLabel} · spójność {msg.sphericalSnapshot.coherencePct.toFixed(1)}% · θ={msg.sphericalSnapshot.thetaDeg}° φ={msg.sphericalSnapshot.phiDeg}° · d=0, Δt=0
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          void onProjectInSphere(
                            `Re-rzutowanie z czatu: ${msg.sphericalSnapshot?.dominantNodeLabel ?? 'Sfera S²'}`,
                          );
                        }}
                        className="cursor-pointer font-sans text-[11px] font-medium text-violet-300 hover:text-violet-100 whitespace-nowrap"
                      >
                        Rzutuj ponownie w S²
                      </button>
                    </div>
                  )}

                  {/* Executed System Actions */}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 space-y-1 border-t border-violet-900/35 pt-2">
                      {msg.actions.map((act) => (
                        <div key={act.id} className="flex flex-wrap items-baseline gap-2 font-mono text-[11px]">
                          <span
                            className={
                              act.status === 'ok'
                                ? 'text-emerald-400'
                                : act.status === 'blocked'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }
                          >
                            {act.status === 'ok' ? '✓' : act.status === 'blocked' ? '▲' : '✖'} {act.action}
                          </span>
                          <span className="font-sans text-slate-400">{act.summary}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Interactive Suggested Action Buttons Inside Messages */}
                  {!isOperator && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-violet-900/35 pt-2.5">
                      {msg.suggestedActions.map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          disabled={sending}
                          onClick={() => {
                            if (act.kind === 'earth' && onNavigateTab && /mapa/i.test(act.label)) {
                              onNavigateTab('earth');
                              return;
                            }
                            void onSend(act.command);
                          }}
                          className="min-h-[34px] cursor-pointer rounded border border-violet-700/50 bg-[#0a0715] px-2.5 py-1 text-xs font-medium text-violet-200 hover:border-violet-500 hover:bg-violet-600/20 whitespace-nowrap disabled:opacity-50"
                        >
                          {act.label}
                        </button>
                      ))}
                      {onNavigateTab && msg.suggestedActions.some((a) => a.kind === 'earth') && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab('earth')}
                          className="min-h-[34px] cursor-pointer rounded border border-sky-700/50 bg-sky-950/30 px-2.5 py-1 text-xs font-medium text-sky-200 hover:bg-sky-900/50 whitespace-nowrap"
                        >
                          Otwórz moduł Ziemia
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}

          {sending && (
            <div className="mr-auto max-w-[75%] rounded-md border border-violet-900/45 bg-[#140e24] px-4 py-2.5 text-xs text-violet-300">
              Konto anastazja_ai przetwarza impuls w sferze S² i punkcie 0D (Δt = 0)…
            </div>
          )}
        </div>

        {/* Interactive Starter Chips, Slash Palette & Composer */}
        <div className="relative border-t border-violet-900/40 bg-[#0a0715] p-3.5 sm:px-5 sm:py-3.5">
          {matchingSlashCommands.length > 0 && (
            <div className="mb-2.5 rounded-md border border-violet-700/60 bg-[#140e24] p-2">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-violet-300">
                <FileText className="h-3 w-3" />
                <span>Polecenia szybkie (/)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {matchingSlashCommands.map((cmd) => (
                  <button
                    key={cmd.slash}
                    type="button"
                    onClick={() => {
                      setInput('');
                      void onSend(cmd.command);
                    }}
                    className="cursor-pointer rounded border border-violet-800/60 bg-[#0a0715] px-2.5 py-1 text-xs text-slate-200 hover:border-violet-500 hover:text-white whitespace-nowrap"
                  >
                    <span className="font-mono text-violet-300">{cmd.slash}</span> · {cmd.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mb-2.5 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {quickPrompts.map((promptText) => (
              <button
                key={promptText}
                type="button"
                disabled={sending}
                onClick={() => {
                  void onSend(promptText);
                }}
                className="shrink-0 whitespace-nowrap cursor-pointer rounded border border-violet-900/50 bg-[#100b1d] px-2.5 py-1.5 text-left text-xs text-slate-300 hover:border-violet-500/70 hover:text-violet-200 disabled:opacity-50"
              >
                {promptText}
              </button>
            ))}
          </div>

          {fileError && <p role="alert" className="mb-2 text-xs text-rose-300">{fileError}</p>}
          {files.length > 0 && <div className="mb-2 flex flex-wrap gap-2">
            {files.map((file, i) => <button key={i} type="button" disabled={reading || sending}
              aria-label={'Usuń ' + file.name} title={'Usuń ' + file.name}
              onClick={() => { setFiles(files.filter((_, n) => n !== i)); setFileError(''); }}
              className="flex max-w-full items-center gap-1.5 rounded-md border border-violet-800/60 bg-violet-950/40 px-2 py-1 text-xs text-violet-200 hover:border-violet-500">
              <FileText size={14} /><span className="truncate">{file.name}</span>
              <span className="shrink-0">{Math.ceil(file.size / 1024)} KB</span><X size={14} />
            </button>)}
            <span className="self-center text-xs text-slate-400">{reading ? 'Przesyłanie i odczyt…' : 'Odczyt lokalny'} · Pliki: {files.length}</span>
          </div>}
          <form onSubmit={handleSubmit} className="flex items-end gap-2"
            onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); selectFiles(e.dataTransfer.files); }}>
            <input ref={picker} type="file" hidden multiple accept={extensions.map(ext => '.' + ext).join(',')}
              onChange={e => { selectFiles(e.target.files); e.target.value = ''; }} />
            <button type="button" disabled={sending || reading} aria-label="Dodaj załączniki"
              title="DOCX, PDF, JPG, PNG, WebP, TXT, MD, CSV, JSON · wybierz wiele plików"
              onClick={() => picker.current?.click()}
              className="grid h-[46px] w-10 shrink-0 place-items-center rounded-md border border-violet-800/60 bg-violet-950/40 text-violet-200 hover:bg-violet-900/60">
              <Paperclip size={18} />
            </button>
            <label className="sr-only" htmlFor="anastazja-chat-input">
              Wiadomość do zintegrowanej SI Anastazja_Os
            </label>
            <textarea
              id="anastazja-chat-input"
              disabled={reading}
              onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); selectFiles(e.clipboardData.files); } }}
              rows={2}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setHistoryCursor(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                  return;
                }
                if (e.key === 'ArrowUp' && (!input.trim() || historyCursor !== null) && operatorHistory.length > 0) {
                  e.preventDefault();
                  const nextIdx =
                    historyCursor === null ? operatorHistory.length - 1 : Math.max(0, historyCursor - 1);
                  setHistoryCursor(nextIdx);
                  setInput(operatorHistory[nextIdx] ?? '');
                  return;
                }
                if (e.key === 'ArrowDown' && historyCursor !== null) {
                  e.preventDefault();
                  if (historyCursor >= operatorHistory.length - 1) {
                    setHistoryCursor(null);
                    setInput('');
                  } else {
                    const nextIdx = historyCursor + 1;
                    setHistoryCursor(nextIdx);
                    setInput(operatorHistory[nextIdx] ?? '');
                  }
                }
              }}
              placeholder="Napisz wiadomość, wpisz / dla poleceń lub wydaj rozkaz subagentowi Anastazja_Os (↑/↓ historia)…"
              className="min-h-[46px] min-w-0 flex-1 resize-none rounded-md border border-violet-900/60 bg-[#07050f] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={sending || reading || (!input.trim() && !files.length)}
              className="inline-flex h-[46px] cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>Wyślij</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};
