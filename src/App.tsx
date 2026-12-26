import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Mic,
  Play,
  Radio,
  RefreshCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
} from 'lucide-react';
import type {
  RonaCharacterVoiceProfile,
  RonaElevenLabsAccountVoice,
  RonaElevenLabsModelChoice,
  RonaExternalCloneApiFormat,
  RonaSpeechQuoteFilterChoice,
  RonaVoiceBankEntry,
  RonaVoiceCatalogSnapshot,
  RonaVoiceCharacterItem,
  RonaVoiceRoutingConfig,
  RonaVoiceStatusSnapshot,
  RonaVoiceSttProvider,
  RonaVoiceTtsProvider,
} from './rona-sdk';
import { conditionAudioArrayBuffer, type ConditionedReferenceAudio } from './audioConditioner';

interface ToastState {
  message: string;
  isError: boolean;
}

const SPEAKER_OPTIONS = Array.from({ length: 10 }, (_, idx) => ({
  id: idx,
  label: `한국어 화자 ${idx + 1}`,
}));

const STT_OPTIONS: Array<{ value: RonaVoiceSttProvider; label: string }> = [
  { value: 'auto_korean_best', label: '자동 최적 한국어 인식' },
  { value: 'pc_qwen3_asr', label: 'PC Qwen3-ASR 한국어' },
  { value: 'pc_zipformer_ko', label: 'PC Zipformer 한국어' },
  { value: 'pc_whisper_ko', label: 'PC Whisper 한국어' },
  { value: 'pc_sensevoice_ko', label: 'PC SenseVoice 한국어' },
  { value: 'ondevice_sherpa_streaming_ko', label: '모바일 실시간 한국어 인식' },
  { value: 'ondevice_sherpa_zipformer_ko', label: '모바일 Zipformer 한국어' },
  { value: 'ondevice_sherpa_qwen3_asr', label: '모바일 Qwen3-ASR 한국어' },
  { value: 'ondevice_sherpa_sensevoice_ko', label: '모바일 SenseVoice 한국어' },
  { value: 'mlkit_system', label: '기기 내장 음성 인식' },
  { value: 'browser_web_speech', label: '브라우저 음성 인식' },
];

const TTS_OPTIONS: Array<{ value: RonaVoiceTtsProvider; label: string }> = [
  { value: 'auto_korean_best', label: '자동 최적 한국어 합성' },
  { value: 'ondevice_zonos3_clone', label: '모바일 ZONOS3-Mini 복제 음성' },
  { value: 'pc_zonos3_clone', label: 'PC ZONOS3-Mini 복제 음성' },
  { value: 'pc_supertonic3_ko', label: 'PC Supertonic-3 한국어' },
  { value: 'pc_external_clone', label: 'PC 외부 복제 서버' },
  { value: 'ondevice_supertonic3_ko', label: '모바일 Supertonic-3 한국어' },
  { value: 'elevenlabs_direct', label: '일레븐랩스 실시간 합성' },
  { value: 'mlkit_system', label: '기기 내장 음성 합성' },
  { value: 'browser_web_speech', label: '브라우저 음성 합성' },
];

const PREVIEW_SAMPLE_STORAGE_KEY = 'rona_voice_preview_sample_v1';

const DEFAULT_PREVIEW_SAMPLE =
  '오늘은 2026년 12월 27일, 오전 2시 35분이에요. 비타민C 500mg을 하루 2번, 3.5% 할인된 1만 2천 원에 샀어요. 구독자 1.2만 명 기념 PDF 파일은 010-1234-5678로 문의 주세요.';

const PREVIEW_SAMPLE_PRESETS: ReadonlyArray<{ id: string; label: string; text: string }> = [
  {
    id: 'numbers_units',
    label: '숫자·단위 발음',
    text: DEFAULT_PREVIEW_SAMPLE,
  },
  {
    id: 'quotes_dialogue',
    label: '따옴표 대사 확인',
    text: '조용히 찻잔을 내려놓으며 미소 지었다. "선생님, 오늘 일정은 오후 3시 30분부터예요." \'사실 조금 더 이야기하고 싶은데.\'',
  },
  {
    id: 'natural_greeting',
    label: '일상 인사',
    text: '"안녕하세요, 선생님. 오늘 하루도 무리하지 마시고 저랑 천천히 이야기 나눠요."',
  },
];

const ELEVENLABS_MODEL_OPTIONS: Array<{ value: RonaElevenLabsModelChoice; label: string }> = [
  { value: 'eleven_flash_v2_5', label: 'Flash v2.5 · 한국어 초저지연' },
  { value: 'eleven_turbo_v2_5', label: 'Turbo v2.5 · 한국어 균형' },
  { value: 'eleven_multilingual_v2', label: 'Multilingual v2 · 다국어 표현' },
  { value: 'eleven_v3', label: 'v3 · 고표현' },
];

type ReadingScopeValue = 'normal' | 'double' | 'single' | 'both' | 'all_narration';

const READING_SCOPE_OPTIONS: Array<{ value: ReadingScopeValue; label: string }> = [
  { value: 'normal', label: '지문 제외 일반 읽기' },
  { value: 'double', label: '큰따옴표 대사만 읽기' },
  { value: 'single', label: '작은따옴표 대사만 읽기' },
  { value: 'both', label: '큰따옴표·작은따옴표만 읽기' },
  { value: 'all_narration', label: '행동 지문 포함 전체 읽기' },
];

function normalizeElevenLabsModel(raw?: string | null): RonaElevenLabsModelChoice {
  const value = (raw || '').trim();
  if (value === 'eleven_v4_turbo' || value === 'eleven_turbo_v2_5') return 'eleven_turbo_v2_5';
  if (value === 'eleven_multilingual_v2') return 'eleven_multilingual_v2';
  if (value === 'eleven_v3') return 'eleven_v3';
  return 'eleven_flash_v2_5';
}

function toReadingScopeValue(
  readNarration: boolean,
  quoteFilter?: RonaSpeechQuoteFilterChoice
): ReadingScopeValue {
  if (quoteFilter === 'double') return 'double';
  if (quoteFilter === 'single') return 'single';
  if (quoteFilter === 'both') return 'both';
  if (readNarration) return 'all_narration';
  return 'normal';
}

function fromReadingScopeValue(scope: ReadingScopeValue): {
  readNarration: boolean;
  quoteFilter: RonaSpeechQuoteFilterChoice;
} {
  switch (scope) {
    case 'double':
      return { readNarration: false, quoteFilter: 'double' };
    case 'single':
      return { readNarration: false, quoteFilter: 'single' };
    case 'both':
      return { readNarration: false, quoteFilter: 'both' };
    case 'all_narration':
      return { readNarration: true, quoteFilter: 'none' };
    default:
      return { readNarration: false, quoteFilter: 'none' };
  }
}

function formatVoiceCategoryLabel(category: string, isCustom: boolean): string {
  switch (category.toLowerCase()) {
    case 'cloned':
      return '복제 보이스';
    case 'professional':
      return '전문 복제';
    case 'generated':
      return '생성 보이스';
    case 'high_quality':
      return '보유 라이브러리';
    case 'premade':
      return '기본 제공';
    default:
      return isCustom ? '내 보유' : '기본 제공';
  }
}

function loadInitialPreviewSample(): string {
  try {
    const saved = window.localStorage.getItem(PREVIEW_SAMPLE_STORAGE_KEY)?.trim();
    if (saved) return saved.slice(0, 600);
  } catch {
    /* ignore storage error */
  }
  return DEFAULT_PREVIEW_SAMPLE;
}

const DEFAULT_ROUTING: RonaVoiceRoutingConfig = {
  enabled: true,
  sttProvider: 'auto_korean_best',
  ttsProvider: 'auto_korean_best',
  koreanLanguageLock: true,
  readNarrationByDefault: false,
  quoteFilter: 'none',
  previewSampleText: DEFAULT_PREVIEW_SAMPLE,
  autoPlayAssistantReplies: false,
  supertonicSpeakerId: 0,
  supertonicSteps: 6,
  externalCloneApiUrl: '',
  externalCloneApiFormat: 'openai_speech',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: '',
  elevenLabsVoiceName: '',
  elevenLabsModelId: 'eleven_flash_v2_5',
};

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const App: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const rawBufferRef = useRef<{ buffer: ArrayBuffer; fileName: string; mimeType: string } | null>(null);
  const sampleDebounceRef = useRef<number | null>(null);
  const sampleInitializedRef = useRef(false);
  const autoFetchedElKeyRef = useRef<string>('');
  const toastTimerRef = useRef<number | null>(null);

  const zone1Ref = useRef<HTMLElement | null>(null);
  const zone2Ref = useRef<HTMLElement | null>(null);
  const zone3Ref = useRef<HTMLElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [status, setStatus] = useState<RonaVoiceStatusSnapshot | null>(null);
  const [catalog, setCatalog] = useState<RonaVoiceCatalogSnapshot | null>(null);
  const [routing, setRouting] = useState<RonaVoiceRoutingConfig>(DEFAULT_ROUTING);
  const [pcVoices, setPcVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [localVoices, setLocalVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [pcBankReady, setPcBankReady] = useState(false);
  const [characters, setCharacters] = useState<RonaVoiceCharacterItem[]>([]);
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [exportedPathMap, setExportedPathMap] = useState<Record<string, string>>({});

  // Staging state for WebAudio conditioning & 3~15s trimming
  const [staged, setStaged] = useState<ConditionedReferenceAudio | null>(null);
  const [stagedName, setStagedName] = useState('');
  const [stagedFileName, setStagedFileName] = useState('');
  const [stagedPromptText, setStagedPromptText] = useState('');
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(12);
  const [conditioningBusy, setConditioningBusy] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [stagedPlaying, setStagedPlaying] = useState(false);

  // ElevenLabs account voice library & import state
  const [pullOpen, setPullOpen] = useState(false);
  const [elApiKey, setElApiKey] = useState('');
  const [elHistoryId, setElHistoryId] = useState('');
  const [elVoiceId, setElVoiceId] = useState('');
  const [pullBusy, setPullBusy] = useState(false);
  const [elVoices, setElVoices] = useState<RonaElevenLabsAccountVoice[]>([]);
  const [elVoicesLoading, setElVoicesLoading] = useState(false);
  const [elFilterTab, setElFilterTab] = useState<'custom' | 'all'>('custom');
  const [elSearchQuery, setElSearchQuery] = useState('');
  const [elPlayingVoiceId, setElPlayingVoiceId] = useState<string | null>(null);
  const [elCloningVoiceId, setElCloningVoiceId] = useState<string | null>(null);

  // Sample & model ops
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [sampleText, setSampleText] = useState<string>(loadInitialPreviewSample);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [playingBankId, setPlayingBankId] = useState<string | null>(null);
  const [androidInstallingId, setAndroidInstallingId] = useState<string | null>(null);
  const [androidZonosInstalling, setAndroidZonosInstalling] = useState(false);
  const [pcInstalling, setPcInstalling] = useState(false);

  const selectedCharacter = useMemo(
    () => characters.find((c) => c.id === selectedCharId) || characters[0] || null,
    [characters, selectedCharId]
  );

  const activeProfile: RonaCharacterVoiceProfile = selectedCharacter?.voiceProfile ?? { mode: 'inherit' };

  const showToast = useCallback((message: string, isError = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast({ message, isError });
    toastTimerRef.current = window.setTimeout(
      () => {
        toastTimerRef.current = null;
        setToast(null);
      },
      isError ? 9000 : 5500
    );
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const scrollToZone = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const syncTheme = useCallback(async () => {
    try {
      const info = await window.rona?.info?.get?.();
      if (info?.theme) {
        document.documentElement.classList.toggle('dark', info.theme === 'dark');
      }
      const lp = info?.launchPayload as { tab?: string; characterId?: string } | undefined;
      if (lp?.characterId) setSelectedCharId(lp.characterId);
      if (lp?.tab === 'models') {
        window.setTimeout(() => zone3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 220);
      }
    } catch {
      /* standalone preview */
    }
  }, []);

  const loadElevenLabsVoices = useCallback(
    async (opts?: { apiKey?: string; forceRefresh?: boolean; silent?: boolean }) => {
      if (!window.rona?.voice?.listElevenLabsVoices) return;
      const key = (opts?.apiKey ?? elApiKey ?? routing.elevenLabsApiKey).trim();
      if (!key) {
        if (!opts?.silent) {
          showToast('일레븐랩스 API 키를 먼저 입력해 주세요.', true);
        }
        return;
      }
      setElVoicesLoading(true);
      try {
        if (key !== routing.elevenLabsApiKey) {
          const updated = await window.rona.voice.updateRouting({ elevenLabsApiKey: key }).catch(() => null);
          if (updated) {
            setRouting({
              ...DEFAULT_ROUTING,
              ...updated,
              elevenLabsModelId: normalizeElevenLabsModel(updated.elevenLabsModelId),
            });
          }
        }
        const res = await window.rona.voice.listElevenLabsVoices({
          apiKey: key,
          forceRefresh: opts?.forceRefresh === true,
        });
        if (!res.ok) {
          throw new Error(res.error || '보이스 목록을 불러오지 못했습니다.');
        }
        const list = Array.isArray(res.voices) ? res.voices : [];
        setElVoices(list);
        const hasCustom = list.some((v) => v.isCustom);
        setElFilterTab((prev) => (prev === 'custom' && !hasCustom && list.length > 0 ? 'all' : prev));
        if (!opts?.silent) {
          const customCount = list.filter((v) => v.isCustom).length;
          showToast(
            customCount > 0
              ? `내 보유 보이스 ${customCount}개를 포함해 총 ${list.length}개를 불러왔습니다.`
              : `총 ${list.length}개의 일레븐랩스 보이스를 불러왔습니다.`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '일레븐랩스 보이스 목록을 불러오지 못했습니다.';
        if (!opts?.silent) showToast(msg, true);
      } finally {
        setElVoicesLoading(false);
      }
    },
    [elApiKey, routing.elevenLabsApiKey, showToast]
  );

  const refreshAll = useCallback(async (quiet = false) => {
    if (!window.rona?.voice) {
      setLoading(false);
      return;
    }
    if (!quiet) setLoading(true);
    try {
      const [st, cat, bank, rt, chars] = await Promise.all([
        window.rona.voice.getStatus().catch(() => null),
        window.rona.voice.getCatalog().catch(() => null),
        window.rona.voice.listVoiceBank().catch(() => null),
        window.rona.voice.getRouting().catch(() => null),
        window.rona.voice.listCharacters().catch(() => [] as RonaVoiceCharacterItem[]),
      ]);
      if (st) {
        setStatus(st);
        setPreviewPlaying(Boolean(st.ttsState?.speaking));
      }
      if (cat) setCatalog(cat);
      if (bank) {
        setPcBankReady(Boolean(bank.pcReady));
        setPcVoices(Array.isArray(bank.pcVoices) ? bank.pcVoices : []);
        setLocalVoices(Array.isArray(bank.localVoices) ? bank.localVoices : []);
      }
      if (rt) {
        const normalizedRt: RonaVoiceRoutingConfig = {
          ...DEFAULT_ROUTING,
          ...rt,
          elevenLabsModelId: normalizeElevenLabsModel(rt.elevenLabsModelId),
        };
        setRouting(normalizedRt);
        setElApiKey((prev) => (prev ? prev : normalizedRt.elevenLabsApiKey || ''));
        if (!sampleInitializedRef.current) {
          sampleInitializedRef.current = true;
          const persistedSample = normalizedRt.previewSampleText?.trim();
          if (persistedSample) {
            setSampleText(persistedSample);
            try {
              window.localStorage.setItem(PREVIEW_SAMPLE_STORAGE_KEY, persistedSample);
            } catch {}
          }
        }
        if (normalizedRt.elevenLabsApiKey && autoFetchedElKeyRef.current !== normalizedRt.elevenLabsApiKey) {
          autoFetchedElKeyRef.current = normalizedRt.elevenLabsApiKey;
          void window.rona.voice
            .listElevenLabsVoices?.({ apiKey: normalizedRt.elevenLabsApiKey })
            .then((res) => {
              if (res?.ok && Array.isArray(res.voices)) {
                setElVoices(res.voices);
                if (!res.voices.some((v) => v.isCustom) && res.voices.length > 0) {
                  setElFilterTab('all');
                }
              }
            })
            .catch(() => {});
        }
      }
      if (Array.isArray(chars)) {
        setCharacters(chars);
        setSelectedCharId((prev) => (prev && chars.some((c) => c.id === prev) ? prev : chars[0]?.id || ''));
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncTheme();
    const unsubTheme = window.rona?.ui?.onThemeChange?.((theme) => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    });
    void refreshAll();
    return () => {
      unsubTheme?.();
    };
  }, [syncTheme, refreshAll]);

  const pcDownloadRunning = Boolean(status?.pcInstallStatus?.running || catalog?.pcInstallStatus?.running);
  const androidDownloadRunning = Boolean(
    status?.androidDownload?.active ||
      status?.androidZonosDownload?.active ||
      androidInstallingId ||
      androidZonosInstalling
  );

  useEffect(() => {
    if (!pcDownloadRunning && !androidDownloadRunning) return;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const [st, cat] = await Promise.all([
            window.rona.voice.getStatus(),
            window.rona.voice.getCatalog(),
          ]);
          setStatus(st);
          setCatalog(cat);
          if (!st.pcInstallStatus?.running) setPcInstalling(false);
          if (!st.androidDownload?.active) setAndroidInstallingId(null);
          if (!st.androidZonosDownload?.active) setAndroidZonosInstalling(false);
        } catch {
          /* ignore transient poll failures */
        }
      })();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pcDownloadRunning, androidDownloadRunning]);

  useEffect(() => {
    return () => {
      if (sampleDebounceRef.current !== null) {
        window.clearTimeout(sampleDebounceRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (staged?.blobUrl) {
        try {
          URL.revokeObjectURL(staged.blobUrl);
        } catch {}
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    };
  }, [staged?.blobUrl]);

  const updateRoutingPatch = async (patch: Partial<RonaVoiceRoutingConfig>) => {
    const optimistic = { ...routing, ...patch };
    setRouting(optimistic);
    if (!window.rona?.voice) return;
    try {
      const next = await window.rona.voice.updateRouting(patch);
      if (next) {
        setRouting({
          ...DEFAULT_ROUTING,
          ...next,
          elevenLabsModelId: normalizeElevenLabsModel(next.elevenLabsModelId),
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '음성 설정 저장에 실패했습니다.', true);
    }
  };

  const persistPreviewSample = useCallback((rawText: string) => {
    if (sampleDebounceRef.current !== null) {
      window.clearTimeout(sampleDebounceRef.current);
      sampleDebounceRef.current = null;
    }
    const normalized = rawText.trim().slice(0, 600) || DEFAULT_PREVIEW_SAMPLE;
    try {
      window.localStorage.setItem(PREVIEW_SAMPLE_STORAGE_KEY, normalized);
    } catch {}
    setRouting((prev) => ({ ...prev, previewSampleText: normalized }));
    if (window.rona?.voice) {
      void window.rona.voice.updateRouting({ previewSampleText: normalized }).catch(() => {});
    }
  }, []);

  const handleSampleTextChange = (nextVal: string) => {
    setSampleText(nextVal);
    try {
      window.localStorage.setItem(PREVIEW_SAMPLE_STORAGE_KEY, nextVal.slice(0, 600));
    } catch {}
    if (sampleDebounceRef.current !== null) {
      window.clearTimeout(sampleDebounceRef.current);
    }
    sampleDebounceRef.current = window.setTimeout(() => {
      sampleDebounceRef.current = null;
      const normalized = nextVal.trim().slice(0, 600) || DEFAULT_PREVIEW_SAMPLE;
      setRouting((prev) => ({ ...prev, previewSampleText: normalized }));
      if (window.rona?.voice) {
        void window.rona.voice.updateRouting({ previewSampleText: normalized }).catch(() => {});
      }
    }, 400);
  };

  const handleSelectPreviewPreset = (presetText: string) => {
    setSampleText(presetText);
    persistPreviewSample(presetText);
  };

  const updateSelectedCharacterProfile = async (patch: Partial<RonaCharacterVoiceProfile>) => {
    if (!selectedCharacter || !window.rona?.voice) return;
    const nextProfile: RonaCharacterVoiceProfile = {
      ...activeProfile,
      ...patch,
    };
    setCharacters((prev) =>
      prev.map((c) => (c.id === selectedCharacter.id ? { ...c, voiceProfile: nextProfile } : c))
    );
    try {
      const res = await window.rona.voice.updateCharacterVoice(selectedCharacter.id, nextProfile);
      if (res?.character) {
        setCharacters((prev) =>
          prev.map((c) => (c.id === selectedCharacter.id ? res.character! : c))
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '캐릭터 음성 저장에 실패했습니다.', true);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setConditioningBusy(true);
    try {
      const rawBuf = await file.arrayBuffer();
      rawBufferRef.current = {
        buffer: rawBuf,
        fileName: file.name,
        mimeType: file.type || '',
      };
      const conditioned = await conditionAudioArrayBuffer(rawBuf, {
        fileName: file.name,
        mimeType: file.type || '',
      });
      if (staged?.blobUrl) {
        try {
          URL.revokeObjectURL(staged.blobUrl);
        } catch {}
      }
      setStaged(conditioned);
      setStagedFileName(file.name);
      setStagedName(selectedCharacter ? `${selectedCharacter.name} 보이스` : file.name.replace(/\.[^.]+$/, ''));
      setTrimStartSec(0);
      setTrimEndSec(Math.min(15, Math.max(3, Number(conditioned.originalDurationSec.toFixed(1)))));
      showToast(`음성 정제 완료 · ${conditioned.durationSec.toFixed(1)}초 WAV 준비됨`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '음성 파일을 불러오지 못했습니다.', true);
    } finally {
      setConditioningBusy(false);
    }
  };

  const handleReconditionTrim = async () => {
    const raw = rawBufferRef.current;
    if (!raw) return;
    setConditioningBusy(true);
    try {
      const safeStart = Math.max(0, trimStartSec);
      const safeEnd = Math.max(safeStart + 0.9, trimEndSec);
      const next = await conditionAudioArrayBuffer(raw.buffer, {
        fileName: raw.fileName,
        mimeType: raw.mimeType,
        trimStartSec: safeStart,
        trimEndSec: safeEnd,
      });
      if (staged?.blobUrl) {
        try {
          URL.revokeObjectURL(staged.blobUrl);
        } catch {}
      }
      setStaged(next);
      showToast(`구간 다듬기 완료 · ${next.durationSec.toFixed(1)}초`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '구간 다듬기에 실패했습니다.', true);
    } finally {
      setConditioningBusy(false);
    }
  };

  const handleToggleStagedPlayback = () => {
    if (!staged?.blobUrl) return;
    if (stagedPlaying && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setStagedPlaying(false);
      return;
    }
    const audio = new Audio(staged.blobUrl);
    previewAudioRef.current = audio;
    audio.onended = () => setStagedPlaying(false);
    audio.onerror = () => setStagedPlaying(false);
    setStagedPlaying(true);
    void audio.play().catch(() => setStagedPlaying(false));
  };

  const handleRegisterStagedVoice = async () => {
    if (!staged || !window.rona?.voice) return;
    setRegisterBusy(true);
    try {
      const res = await window.rona.voice.importVoice({
        name: stagedName.trim() || (selectedCharacter ? `${selectedCharacter.name} 보이스` : '새 보이스'),
        wavBase64: staged.wavBase64,
        durationSec: staged.durationSec,
        sampleRate: staged.sampleRate,
        promptText: stagedPromptText.trim(),
        sourceFileName: stagedFileName || 'voice.wav',
        syncToPc: true,
      });
      if (!res.ok) {
        throw new Error(res.error || '보이스 등록에 실패했습니다.');
      }
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: res.pcVoiceId || undefined,
          localVoiceBlobId: res.localId || undefined,
          sampleLabel: res.entry?.name || stagedName.trim(),
          promptText: res.entry?.promptText || stagedPromptText.trim() || undefined,
          autoPlayReplies: true,
        });
      }
      const preferOndeviceZonos = Boolean(
        status?.isNativeAndroid && !(catalog?.pcAllowed && zonosInstalled)
      );
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: preferOndeviceZonos ? 'ondevice_zonos3_clone' : 'pc_zonos3_clone',
        autoPlayAssistantReplies: true,
      });
      setStaged(null);
      setStagedPromptText('');
      rawBufferRef.current = null;
      await refreshAll(true);
      const savedPath = res.savedFilePath || res.entry?.savedFilePath;
      showToast(
        savedPath
          ? `보이스 WAV 저장 완료 · ${savedPath}`
          : res.pcVoiceId
            ? 'PC와 기기 보이스 보관함에 등록하고 바로 장착했습니다.'
            : '기기 보이스 보관함에 등록하고 바로 장착했습니다.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '보이스 등록에 실패했습니다.', true);
    } finally {
      setRegisterBusy(false);
    }
  };

  const handleEquipClonedVoice = async (entry: RonaVoiceBankEntry) => {
    if (!window.rona?.voice) return;
    try {
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: entry.source === 'pc' ? entry.id : entry.pcVoiceId || undefined,
          localVoiceBlobId: entry.source === 'local' ? entry.id : undefined,
          elevenLabsVoiceId: entry.elevenLabsVoiceId || activeProfile.elevenLabsVoiceId,
          sampleLabel: entry.name,
          promptText: entry.promptText,
          autoPlayReplies: true,
        });
      }
      const preferOndeviceZonos = Boolean(
        status?.isNativeAndroid && !(catalog?.pcAllowed && zonosInstalled)
      );
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: preferOndeviceZonos ? 'ondevice_zonos3_clone' : 'pc_zonos3_clone',
        autoPlayAssistantReplies: true,
      });
      showToast(
        preferOndeviceZonos
          ? selectedCharacter
            ? `${selectedCharacter.name} 캐릭터와 전역 음성을 휴대폰 단독 "${entry.name}" 무료 복제 보이스로 장착했습니다.`
            : `전역 음성을 휴대폰 단독 "${entry.name}" 무료 복제 보이스로 장착했습니다.`
          : selectedCharacter
            ? `${selectedCharacter.name} 캐릭터와 전역 음성을 "${entry.name}" 무료 복제 보이스로 장착했습니다.`
            : `전역 음성을 "${entry.name}" 무료 복제 보이스로 장착했습니다.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '복제 보이스 장착에 실패했습니다.', true);
    }
  };

  const handleExportVoiceWav = async (entry: RonaVoiceBankEntry) => {
    if (!window.rona?.voice?.exportVoiceToDownloads) {
      showToast('현재 호스트 버전에서 WAV 내보내기를 지원하지 않습니다.', true);
      return;
    }
    setExportingId(entry.id);
    try {
      const res = await window.rona.voice.exportVoiceToDownloads({
        voiceId: entry.id,
        source: entry.source,
      });
      if (!res.ok) {
        throw new Error(res.error || '다운로드 폴더에 WAV 파일을 저장하지 못했습니다.');
      }
      if (res.savedFilePath) {
        setExportedPathMap((prev) => ({ ...prev, [`${entry.source}:${entry.id}`]: res.savedFilePath! }));
        showToast(`WAV 저장 완료 · ${res.savedFilePath}`);
      } else {
        showToast(`"${entry.name}" WAV 파일을 다운로드 폴더에 저장했습니다.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'WAV 저장에 실패했습니다.', true);
    } finally {
      setExportingId(null);
    }
  };

  const handleOpenVoicesFolder = async () => {
    if (!window.rona?.voice?.openVoicesFolder) {
      showToast('저장 폴더 열기 기능을 사용할 수 없습니다.', true);
      return;
    }
    try {
      const res = await window.rona.voice.openVoicesFolder();
      if (!res.ok) {
        throw new Error(res.error || '보이스 저장 폴더를 열지 못했습니다.');
      }
      showToast(res.folderPath ? `저장 폴더 열림 · ${res.folderPath}` : '보이스 저장 폴더를 열었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '보이스 저장 폴더를 열지 못했습니다.', true);
    }
  };

  const handleEquipElevenLabsRealtime = async (voice: RonaElevenLabsAccountVoice) => {
    if (!window.rona?.voice) return;
    const apiKey = elApiKey.trim() || routing.elevenLabsApiKey;
    const modelId = normalizeElevenLabsModel(activeProfile.elevenLabsModelId || routing.elevenLabsModelId);
    try {
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'elevenlabs_direct',
          elevenLabsVoiceId: voice.voiceId,
          elevenLabsModelId: modelId,
          sampleLabel: voice.name,
          autoPlayReplies: true,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: 'elevenlabs_direct',
        elevenLabsApiKey: apiKey,
        elevenLabsVoiceId: voice.voiceId,
        elevenLabsVoiceName: voice.name,
        elevenLabsModelId: modelId,
        autoPlayAssistantReplies: true,
      });
      showToast(
        selectedCharacter
          ? `${selectedCharacter.name} 및 전역 설정을 "${voice.name}" 실시간 발화로 즉시 전환했습니다.`
          : `전역 설정을 "${voice.name}" 일레븐랩스 실시간 발화로 즉시 전환했습니다.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '실시간 보이스 장착에 실패했습니다.', true);
    }
  };

  const handlePreviewElevenLabsVoice = async (voice: RonaElevenLabsAccountVoice) => {
    if (elPlayingVoiceId === voice.voiceId) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      if (window.rona?.voice) {
        await window.rona.voice.stopSpeak().catch(() => {});
      }
      setElPlayingVoiceId(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPlayingBankId(null);
    setElPlayingVoiceId(voice.voiceId);
    try {
      if (voice.previewUrl) {
        const audio = new Audio(voice.previewUrl);
        previewAudioRef.current = audio;
        audio.onended = () => setElPlayingVoiceId(null);
        audio.onerror = () => setElPlayingVoiceId(null);
        await audio.play();
        return;
      }
      if (!window.rona?.voice) {
        setElPlayingVoiceId(null);
        return;
      }
      persistPreviewSample(sampleText);
      const apiKey = elApiKey.trim() || routing.elevenLabsApiKey;
      if (apiKey && apiKey !== routing.elevenLabsApiKey) {
        await updateRoutingPatch({ elevenLabsApiKey: apiKey });
      }
      const res = await window.rona.voice.previewSpeak({
        text: sampleText.trim() || DEFAULT_PREVIEW_SAMPLE,
        voiceProfile: {
          mode: 'elevenlabs_direct',
          elevenLabsVoiceId: voice.voiceId,
          elevenLabsModelId: normalizeElevenLabsModel(routing.elevenLabsModelId),
          sampleLabel: voice.name,
        },
        itemId: `voice-studio-el-${voice.voiceId}`,
      });
      if (!res.ok && res.error) {
        showToast(res.error, true);
      }
      setElPlayingVoiceId(null);
    } catch (err) {
      setElPlayingVoiceId(null);
      showToast(err instanceof Error ? err.message : '보이스 미리듣기에 실패했습니다.', true);
    }
  };

  const handleExtractFreeWavSample = async (voice: RonaElevenLabsAccountVoice) => {
    if (!window.rona?.voice) return;
    const apiKey = elApiKey.trim() || routing.elevenLabsApiKey;
    if (!apiKey) {
      showToast('일레븐랩스 API 키를 먼저 입력해 주세요.', true);
      return;
    }
    setElCloningVoiceId(voice.voiceId);
    try {
      if (apiKey !== routing.elevenLabsApiKey) {
        await updateRoutingPatch({ elevenLabsApiKey: apiKey });
      }
      const res = await window.rona.voice.pullElevenLabs({
        apiKey,
        voiceId: voice.voiceId,
        sampleId: voice.sampleId,
        name: voice.name,
      });
      if (!res.ok) throw new Error(res.error || '무료 WAV 샘플 추출에 실패했습니다.');
      await refreshAll(true);
      const pathText = res.savedFilePath ? ` · 저장 경로: ${res.savedFilePath}` : '';
      showToast(`"${voice.name}" 무료 샘플을 구역 1 보관함에 WAV로 저장했습니다${pathText}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '무료 WAV 샘플 추출에 실패했습니다.', true);
    } finally {
      setElCloningVoiceId(null);
    }
  };

  const handlePullElevenLabsById = async () => {
    if (!window.rona?.voice) return;
    const apiKey = elApiKey.trim() || routing.elevenLabsApiKey;
    const historyItemId = elHistoryId.trim();
    const voiceId = elVoiceId.trim();
    if (!apiKey) {
      showToast('일레븐랩스 API 키를 입력해 주세요.', true);
      return;
    }
    if (!historyItemId && !voiceId) {
      showToast('기록 ID 또는 보이스 ID를 입력해 주세요.', true);
      return;
    }
    setPullBusy(true);
    try {
      if (apiKey !== routing.elevenLabsApiKey) {
        await updateRoutingPatch({ elevenLabsApiKey: apiKey });
      }
      const res = await window.rona.voice.pullElevenLabs({
        apiKey,
        historyItemId: historyItemId || undefined,
        voiceId: voiceId || undefined,
        name: selectedCharacter ? `${selectedCharacter.name} 보이스` : '일레븐랩스 샘플',
      });
      if (!res.ok) throw new Error(res.error || '무료 샘플 가져오기에 실패했습니다.');
      setElHistoryId('');
      await refreshAll(true);
      const pathText = res.savedFilePath ? ` · 저장 경로: ${res.savedFilePath}` : '';
      showToast(`보이스 보관함에 WAV 저장을 완료했습니다${pathText}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '무료 샘플 가져오기에 실패했습니다.', true);
    } finally {
      setPullBusy(false);
    }
  };

  const handleUseOfflineDefaultSpeaker = async (speakerId: number) => {
    const provider: RonaVoiceTtsProvider = status?.isNativeAndroid
      ? 'ondevice_supertonic3_ko'
      : pcBankReady
        ? 'pc_supertonic3_ko'
        : 'auto_korean_best';
    try {
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'preset_voice',
          supertonicSpeakerId: speakerId,
          sampleLabel: `한국어 화자 ${speakerId + 1}`,
          autoPlayReplies: true,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: provider,
        supertonicSpeakerId: speakerId,
        autoPlayAssistantReplies: true,
      });
      showToast(`오프라인 기본 음성 한국어 화자 ${speakerId + 1}번으로 전환했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '오프라인 기본 음성 전환에 실패했습니다.', true);
    }
  };

  const handleSyncLocalToPc = async (localId: string) => {
    if (!window.rona?.voice) return;
    setSyncingId(localId);
    try {
      const res = await window.rona.voice.importVoice({ localVoiceId: localId, syncToPc: true });
      if (!res.ok) throw new Error(res.error || 'PC 동기화에 실패했습니다.');
      if (selectedCharacter && activeProfile.localVoiceBlobId === localId && res.pcVoiceId) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: res.pcVoiceId,
        });
      }
      await refreshAll(true);
      showToast('로컬 보이스를 PC 서버 보이스 보관함으로 동기화했습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PC 동기화에 실패했습니다.', true);
    } finally {
      setSyncingId(null);
    }
  };

  const handlePlayBankSample = async (entry: RonaVoiceBankEntry) => {
    if (playingBankId === entry.id && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPlayingBankId(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    try {
      if (entry.audioUrl) {
        const audio = new Audio(entry.audioUrl);
        previewAudioRef.current = audio;
        setPlayingBankId(entry.id);
        audio.onended = () => setPlayingBankId(null);
        audio.onerror = () => setPlayingBankId(null);
        await audio.play();
        return;
      }
      if (!window.rona?.voice) return;
      setPlayingBankId(entry.id);
      const res = await window.rona.voice.previewSpeak({
        localVoiceBlobId: entry.source === 'local' ? entry.id : undefined,
        voiceBankId: entry.source === 'pc' ? entry.id : undefined,
      });
      if (res.audioDataUrl) {
        const audio = new Audio(res.audioDataUrl);
        previewAudioRef.current = audio;
        audio.onended = () => setPlayingBankId(null);
        audio.onerror = () => setPlayingBankId(null);
        await audio.play();
      } else {
        setPlayingBankId(null);
      }
    } catch (err) {
      setPlayingBankId(null);
      showToast(err instanceof Error ? err.message : '샘플 재생에 실패했습니다.', true);
    }
  };

  const handleDeleteBankVoice = async (entry: RonaVoiceBankEntry) => {
    if (!window.rona?.voice) return;
    try {
      const res = await window.rona.voice.deleteVoice({ voiceId: entry.id, target: entry.source });
      if (!res.ok) throw new Error(res.error || '삭제에 실패했습니다.');
      if (selectedCharacter) {
        if (entry.source === 'pc' && activeProfile.voiceBankId === entry.id) {
          await updateSelectedCharacterProfile({ voiceBankId: undefined });
        } else if (entry.source === 'local' && activeProfile.localVoiceBlobId === entry.id) {
          await updateSelectedCharacterProfile({ localVoiceBlobId: undefined });
        }
      }
      await refreshAll(true);
      showToast(`"${entry.name}" 보이스를 보관함에서 삭제했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '삭제에 실패했습니다.', true);
    }
  };

  const handlePreviewSpeak = async () => {
    if (!window.rona?.voice) return;
    if (previewPlaying) {
      await window.rona.voice.stopSpeak();
      setPreviewPlaying(false);
      return;
    }
    persistPreviewSample(sampleText);
    setPreviewPlaying(true);
    try {
      const res = await window.rona.voice.previewSpeak({
        text: sampleText.trim() || DEFAULT_PREVIEW_SAMPLE,
        characterId: selectedCharacter?.id,
        voiceProfile: selectedCharacter ? activeProfile : undefined,
        itemId: `voice-studio-preview-${selectedCharacter?.id || 'global'}`,
      });
      if (!res.ok && res.error) {
        showToast(res.error, true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '한국어 샘플 미리듣기에 실패했습니다.', true);
    } finally {
      setPreviewPlaying(false);
    }
  };

  const handleInstallPc = async (ids: string[]) => {
    if (!window.rona?.voice || ids.length === 0) return;
    setPcInstalling(true);
    try {
      const res = await window.rona.voice.installModel({ target: 'pc', ids });
      if (!res.ok && res.error) {
        showToast(res.error, true);
        setPcInstalling(false);
      } else {
        showToast('PC 서버 음성 모델 설치를 시작했습니다.');
      }
      await refreshAll(true);
    } catch (err) {
      setPcInstalling(false);
      showToast(err instanceof Error ? err.message : 'PC 음성 모델 설치 요청에 실패했습니다.', true);
    }
  };

  const handleCancelPcInstall = async () => {
    if (!window.rona?.voice) return;
    try {
      await window.rona.voice.cancelInstall({ target: 'pc' });
      setPcInstalling(false);
      await refreshAll(true);
      showToast('PC 모델 설치를 취소했습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '설치 취소에 실패했습니다.', true);
    }
  };

  const handleInstallAndroid = async (modelId: string) => {
    if (!window.rona?.voice) return;
    setAndroidInstallingId(modelId);
    try {
      const res = await window.rona.voice.installModel({ target: 'android', modelId });
      if (!res.ok && res.error) {
        showToast(res.error, true);
      } else {
        showToast('온디바이스 한국어 음성 모델 설치를 완료했습니다.');
      }
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '모바일 모델 설치에 실패했습니다.', true);
    } finally {
      setAndroidInstallingId(null);
    }
  };

  const handleInstallAndroidZonos = async () => {
    if (!window.rona?.voice) return;
    setAndroidZonosInstalling(true);
    try {
      const res = await window.rona.voice.installModel({ target: 'android', modelId: 'zonos3-mini' });
      if (!res.ok && res.error) {
        showToast(res.error, true);
      } else {
        showToast('모바일 온디바이스 ZONOS3-Mini 무료 복제 모델 설치를 완료했습니다.');
      }
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '모바일 복제 모델 설치에 실패했습니다.', true);
    } finally {
      setAndroidZonosInstalling(false);
    }
  };

  const handleCancelAndroidZonos = async () => {
    if (!window.rona?.voice) return;
    try {
      await window.rona.voice.cancelInstall({ target: 'android' });
      setAndroidZonosInstalling(false);
      await refreshAll(true);
      showToast('모바일 복제 모델 다운로드를 취소했습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '다운로드 취소에 실패했습니다.', true);
    }
  };

  const handleCancelAndroidInstall = async () => {
    if (!window.rona?.voice) return;
    try {
      await window.rona.voice.cancelInstall({ target: 'android' });
      setAndroidInstallingId(null);
      await refreshAll(true);
      showToast('모바일 모델 다운로드를 취소했습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '취소에 실패했습니다.', true);
    }
  };

  const pcArtifacts = catalog?.pcArtifacts || [];
  const androidModels = catalog?.androidModels || status?.sherpaStatus?.models || [];
  const missingPcRecommended = pcArtifacts.filter((a) => a.recommended && !a.installed).map((a) => a.id);
  const pcInstallStatus = status?.pcInstallStatus || catalog?.pcInstallStatus || null;
  const dedupedLocalVoices = localVoices.filter(
    (lv) => !lv.pcVoiceId || !pcVoices.some((pv) => pv.id === lv.pcVoiceId)
  );
  const allBankVoices = [...pcVoices, ...dedupedLocalVoices];

  const zonosArtifact = useMemo(
    () =>
      pcArtifacts.find(
        (a) => a.id.toLowerCase().includes('zonos') || a.name.toLowerCase().includes('zonos')
      ) || null,
    [pcArtifacts]
  );
  const zonosInstalled = Boolean(
    zonosArtifact?.installed ||
      (status?.pcAudioStatus && (status.pcAudioStatus as Record<string, unknown>).zonosReady)
  );
  const androidZonosInstalled = Boolean(status?.androidZonosInstalled || status?.androidZonosReady);
  const androidZonosDl = status?.androidZonosDownload;
  const androidZonosBusy = Boolean(androidZonosDl?.active || androidZonosInstalling);
  const cloneEngineReady = Boolean(
    (catalog?.pcAllowed && zonosInstalled) || (status?.isNativeAndroid && androidZonosInstalled)
  );
  const isPcDesktopMode = !status?.isNativeAndroid && Boolean(pcBankReady || catalog?.pcAllowed);

  const elCustomCount = useMemo(() => elVoices.filter((v) => v.isCustom).length, [elVoices]);
  const filteredElVoices = useMemo(() => {
    const q = elSearchQuery.trim().toLowerCase();
    return elVoices.filter((v) => {
      if (elFilterTab === 'custom' && !v.isCustom) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.voiceId.toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q)
      );
    });
  }, [elVoices, elFilterTab, elSearchQuery]);

  const globalReadingScope = toReadingScopeValue(routing.readNarrationByDefault, routing.quoteFilter);
  const activeSpeakerId = activeProfile.supertonicSpeakerId ?? routing.supertonicSpeakerId;

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden px-3.5 sm:px-6 pt-3 pb-28">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Header + Quick Zone Jump + Character & Sample Preview */}
        <section className="kora-surface rounded-[22px] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, #0EA5E9 14%, transparent)',
                  border: '1px solid color-mix(in srgb, #0EA5E9 26%, transparent)',
                  color: '#0EA5E9',
                }}
              >
                <Mic className="w-5 h-5" strokeWidth={1.85} />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--kora-text)]">
                  보이스 스튜디오
                </h1>
                <p className="text-xs text-[var(--kora-text-muted)]">
                  무료 복제 보이스 · 일레븐랩스 보유 보이스 · 오프라인 기본 화자를 한 화면에서 바로 전환합니다.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll()}
              className="kora-btn-glass min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
          </div>

          {/* 3-Zone Quick Navigation Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => scrollToZone(zone1Ref)}
              className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <HardDrive className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span className="truncate">구역 1 · 무료 복제 보관함</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToZone(zone2Ref)}
              className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-500 shrink-0" />
              <span className="truncate">구역 2 · 일레븐랩스 목록</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToZone(zone3Ref)}
              className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">구역 3 · 오프라인 화자 · 모델</span>
            </button>
          </div>

          {/* Active Character Selector & Test Bar */}
          <div className="pt-3 border-t border-[var(--kora-border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-sky-500 shrink-0" />
                <span className="text-xs font-semibold text-[var(--kora-text)]">
                  적용 대상 캐릭터
                </span>
                {selectedCharacter?.voiceProfile?.sampleLabel && (
                  <span className="text-[11px] px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-200 font-medium truncate max-w-[180px]">
                    현재 · {selectedCharacter.voiceProfile.sampleLabel}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handlePreviewSpeak()}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  previewPlaying
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/35'
                    : 'kora-btn-primary'
                }`}
              >
                {previewPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5" />}
                <span>{previewPlaying ? '미리듣기 중지' : '현재 장착 목소리 미리듣기'}</span>
              </button>
            </div>

            {characters.length > 0 ? (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {characters.map((ch) => {
                  const active = selectedCharacter?.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedCharId(ch.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 shrink-0 transition ${
                        active
                          ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                          : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                      }`}
                    >
                      {ch.avatar ? (
                        <img src={ch.avatar} alt={ch.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                      ) : (
                        <User className="w-4 h-4 shrink-0 opacity-70" />
                      )}
                      <span className="max-w-[120px] truncate">{ch.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--kora-text-muted)]">
                등록된 캐릭터가 없어 전역 기본 음성 설정에 바로 반영됩니다.
              </p>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                  발음 테스트 문장
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PREVIEW_SAMPLE_PRESETS.map((preset) => {
                    const activePreset = sampleText.trim() === preset.text;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreviewPreset(preset.text)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold transition ${
                          activePreset
                            ? 'bg-sky-500/18 text-sky-700 dark:text-sky-200 border border-sky-500/45'
                            : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <textarea
                rows={2}
                value={sampleText}
                onChange={(e) => handleSampleTextChange(e.target.value)}
                onBlur={() => persistPreviewSample(sampleText)}
                placeholder="미리듣기할 한국어 테스트 문장을 입력하세요"
                className="kora-input w-full px-3 py-2.5 rounded-xl text-xs leading-relaxed resize-y"
              />
            </div>
          </div>
        </section>

        {/* ==================== ZONE 1: FREE VOICE CLONING & VAULT ==================== */}
        <section ref={zone1Ref} className="kora-surface rounded-[22px] p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[var(--kora-text)] flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 text-xs font-bold">
                  구역 1
                </span>
                <span>무료 보이스 복제 및 내 보이스 보관함</span>
              </h2>
              {isPcDesktopMode && (
                <button
                  type="button"
                  onClick={() => void handleOpenVoicesFolder()}
                  className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <FolderOpen className="w-4 h-4 text-sky-500" />
                  <span>저장 폴더 열기</span>
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--kora-text-muted)]">
              음성 파일을 올리거나 일레븐랩스 무료 샘플 추출로 저장한 실제 WAV 파일을 ZONOS3-Mini 엔진으로 크레딧 소모 없이 복제 발화하는 구역입니다.
            </p>
          </div>

          {/* Clone Engine Status Badge */}
          <div
            className={`rounded-2xl border p-3.5 space-y-3 ${
              cloneEngineReady
                ? 'border-emerald-500/35 bg-emerald-500/10'
                : 'border-sky-500/35 bg-sky-500/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {cloneEngineReady ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                ) : (
                  <CloudDownload className="w-5 h-5 text-sky-500 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--kora-text)]">
                    {catalog?.pcAllowed && zonosInstalled
                      ? 'PC ZONOS3-Mini 복제 엔진 준비됨'
                      : status?.isNativeAndroid && androidZonosInstalled
                        ? '휴대폰 단독 ZONOS3-Mini 무료 복제 준비됨'
                        : status?.isNativeAndroid
                          ? '모바일 온디바이스 ZONOS3-Mini 무료 복제 모델 설치 필요'
                          : catalog?.pcAllowed
                            ? 'PC 연결됨 · ZONOS3-Mini 복제 모델 설치 필요'
                            : '무료 보이스 복제 엔진을 설치하면 크레딧 없이 발화합니다'}
                  </div>
                  <p className="text-[11px] text-[var(--kora-text-secondary)] mt-0.5">
                    {catalog?.pcAllowed && zonosInstalled
                      ? '아래 보관함의 WAV 보이스를 장착하면 PC에서 크레딧 소모 없이 즉시 한국어로 복제 발화합니다.'
                      : status?.isNativeAndroid && androidZonosInstalled
                        ? 'PC가 꺼져 있어도 휴대폰 혼자 등록한 WAV 목소리로 크레딧 0원 오프라인 복제 발화합니다.'
                        : status?.isNativeAndroid
                          ? '약 1.1 GB 모델 3종을 한 번만 받으면 PC 없이 휴대폰 단독으로 무료 음성 복제를 사용할 수 있습니다.'
                          : catalog?.pcAllowed
                            ? '오른쪽 원탭 버튼으로 ZONOS3-Mini 모델을 설치하면 바로 무료 복제 음성을 사용할 수 있습니다.'
                            : 'PC 데스크톱 또는 Android 앱에서 무료 복제 모델을 설치해 사용할 수 있습니다.'}
                  </p>
                </div>
              </div>

              {catalog?.pcAllowed && !zonosInstalled && zonosArtifact && (
                <button
                  type="button"
                  disabled={Boolean(pcInstallStatus?.running) || pcInstalling}
                  onClick={() => void handleInstallPc([zonosArtifact.id])}
                  className="kora-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  {pcInstallStatus?.running || pcInstalling ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>원탭 모델 설치</span>
                </button>
              )}

              {status?.isNativeAndroid && !androidZonosInstalled && (
                <div className="flex items-center gap-2 shrink-0">
                  {androidZonosBusy ? (
                    <button
                      type="button"
                      onClick={() => void handleCancelAndroidZonos()}
                      className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-300 inline-flex items-center gap-1.5"
                    >
                      <X className="w-4 h-4" />
                      <span>취소</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleInstallAndroidZonos()}
                      className="kora-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      <span>모바일 복제 모델 설치 · 약 1.1 GB</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {status?.isNativeAndroid && androidZonosBusy && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--kora-text-secondary)]">
                  <span className="truncate">{androidZonosDl?.phase || 'ZONOS3-Mini 모델 파일 다운로드 중...'}</span>
                  <span className="tabular-nums shrink-0">{Math.round(androidZonosDl?.percent ?? 0)}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-950/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all duration-300"
                    style={{ width: `${Math.max(4, Math.min(100, Math.round(androidZonosDl?.percent ?? 4)))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Upload & Condition WAV */}
          <div className="rounded-2xl border border-[var(--kora-border)] bg-[var(--kora-surface-2)] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[var(--kora-text)]">
                  내 음성 파일 올려서 WAV 보관함에 등록
                </div>
                <p className="text-[11px] text-[var(--kora-text-muted)] mt-0.5">
                  MP3, WAV, M4A, OGG 파일을 44.1kHz 모노 WAV로 자동 정제해 저장합니다.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.ogg,.pcm,audio/*"
                onChange={(e) => void handleFileSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={conditioningBusy}
                onClick={() => fileInputRef.current?.click()}
                className="kora-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                {conditioningBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>음성 파일 선택</span>
              </button>
            </div>

            {staged && (
              <div className="rounded-2xl border border-sky-500/35 bg-sky-500/[0.06] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                  <span className="font-semibold text-[var(--kora-text)] truncate">{stagedFileName}</span>
                  <span className="text-[11px] text-[var(--kora-text-secondary)] tabular-nums">
                    정제 {staged.durationSec.toFixed(1)}초 · 원본 {staged.originalDurationSec.toFixed(1)}초
                  </span>
                </div>

                <div className="h-14 flex items-end gap-[2px] px-2.5 py-2 rounded-xl bg-slate-950/10 dark:bg-black/35">
                  {staged.waveformPeaks.map((pk, idx) => (
                    <span
                      key={idx}
                      className="flex-1 rounded-full bg-sky-500/85 dark:bg-sky-400/85 min-h-[3px]"
                      style={{ height: `${Math.max(8, Math.min(100, Math.round(pk * 135)))}%` }}
                    />
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-medium text-[var(--kora-text-secondary)]">
                      시작 지점 · {trimStartSec.toFixed(1)}초
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, Number((staged.originalDurationSec - 1).toFixed(1)))}
                      step={0.1}
                      value={trimStartSec}
                      onChange={(e) => {
                        const nextStart = Number(e.target.value);
                        setTrimStartSec(nextStart);
                        if (trimEndSec < nextStart + 1) {
                          setTrimEndSec(Math.min(staged.originalDurationSec, nextStart + 3));
                        }
                      }}
                      className="w-full accent-sky-500"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-medium text-[var(--kora-text-secondary)]">
                      종료 지점 · {trimEndSec.toFixed(1)}초 · 권장 3~15초
                    </span>
                    <input
                      type="range"
                      min={Math.min(staged.originalDurationSec, trimStartSec + 1)}
                      max={Math.min(staged.originalDurationSec, trimStartSec + 15)}
                      step={0.1}
                      value={trimEndSec}
                      onChange={(e) => setTrimEndSec(Number(e.target.value))}
                      className="w-full accent-sky-500"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={stagedName}
                    onChange={(e) => setStagedName(e.target.value)}
                    placeholder="보이스 표시 이름"
                    className="kora-input min-h-[44px] px-3 rounded-xl text-xs"
                  />
                  <input
                    type="text"
                    value={stagedPromptText}
                    onChange={(e) => setStagedPromptText(e.target.value)}
                    placeholder="한국어 대본 · 비워두면 자동 전사"
                    className="kora-input min-h-[44px] px-3 rounded-xl text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleStagedPlayback}
                      className="kora-btn-glass min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {stagedPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{stagedPlaying ? '정지' : '정제본 듣기'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={conditioningBusy}
                      onClick={() => void handleReconditionTrim()}
                      className="kora-btn-glass min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>구간 다시 다듬기</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={registerBusy}
                    onClick={() => void handleRegisterStagedVoice()}
                    className="kora-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {registerBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>WAV 저장 후 바로 장착</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Voice Bank Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--kora-text-secondary)]">
                내 보이스 보관함 · {allBankVoices.length}개
              </h3>
              <button
                type="button"
                onClick={() => void refreshAll(true)}
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-sky-600 dark:text-sky-400 inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>목록 갱신</span>
              </button>
            </div>

            {allBankVoices.length === 0 ? (
              <div className="kora-glass-tile rounded-2xl p-6 text-center text-xs text-[var(--kora-text-muted)]">
                보관함이 비어 있습니다. 위에서 음성 파일을 올리거나 구역 2에서 무료 WAV 샘플을 추출해 보세요.
              </div>
            ) : (
              <div className="space-y-2.5">
                {allBankVoices.map((entry) => {
                  const key = `${entry.source}:${entry.id}`;
                  const isEquipped =
                    (routing.ttsProvider === 'pc_zonos3_clone' ||
                      routing.ttsProvider === 'ondevice_zonos3_clone') &&
                    ((entry.source === 'pc' && activeProfile.voiceBankId === entry.id) ||
                      (entry.source === 'local' && activeProfile.localVoiceBlobId === entry.id));
                  const displayedPath = exportedPathMap[key] || entry.savedFilePath || '';

                  return (
                    <div
                      key={key}
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        isEquipped ? 'border-sky-500/60 bg-sky-500/10' : 'kora-glass-tile'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs sm:text-sm font-bold text-[var(--kora-text)] truncate">
                              {entry.name}
                            </span>
                            <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-200 font-semibold">
                              {entry.source === 'pc' ? 'PC 보관' : '기기 보관'}
                            </span>
                            <span className="text-[11px] text-[var(--kora-text-muted)] tabular-nums">
                              {(entry.durationSec ?? 0).toFixed(1)}초
                            </span>
                            {isEquipped && (
                              <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 font-bold">
                                장착됨
                              </span>
                            )}
                          </div>
                          {displayedPath ? (
                            <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-950/5 dark:bg-white/5 border border-[var(--kora-border)] text-[var(--kora-text-secondary)] break-all">
                              저장 경로: {displayedPath}
                            </div>
                          ) : (
                            <div className="text-[11px] text-[var(--kora-text-muted)]">
                              내부 보관함에 저장됨 · 아래 버튼으로 다운로드 폴더 WAV 저장 가능
                            </div>
                          )}
                          {entry.promptText && (
                            <div className="text-[11px] text-[var(--kora-text-muted)] truncate">
                              대본: {entry.promptText}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleEquipClonedVoice(entry)}
                          className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                            isEquipped ? 'kora-btn-glass text-sky-600 dark:text-sky-300' : 'kora-btn-primary'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                          <span>이 복제 보이스로 장착</span>
                        </button>

                        {isPcDesktopMode ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenVoicesFolder()}
                            className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <FolderOpen className="w-4 h-4 text-sky-500" />
                            <span>저장 폴더 열기</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={exportingId === entry.id}
                            onClick={() => void handleExportVoiceWav(entry)}
                            className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            {exportingId === entry.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Download className="w-4 h-4 text-sky-500" />
                            )}
                            <span>다운로드 폴더에 WAV 저장</span>
                          </button>
                        )}

                        {entry.source === 'local' && pcBankReady && (
                          <button
                            type="button"
                            disabled={syncingId === entry.id}
                            onClick={() => void handleSyncLocalToPc(entry.id)}
                            className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold text-sky-600 dark:text-sky-300"
                          >
                            {syncingId === entry.id ? '동기화 중' : 'PC 동기화'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handlePlayBankSample(entry)}
                          className="kora-btn-glass min-h-[44px] min-w-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1"
                          title="샘플 재생"
                        >
                          {playingBankId === entry.id ? (
                            <Square className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>{playingBankId === entry.id ? '정지' : '듣기'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteBankVoice(entry)}
                          className="kora-btn-glass min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center text-rose-500"
                          title="보이스 삭제"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ==================== ZONE 2: ELEVENLABS ACCOUNT VOICES ==================== */}
        <section ref={zone2Ref} className="kora-surface rounded-[22px] p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[var(--kora-text)] flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-300 text-xs font-bold">
                  구역 2
                </span>
                <span>일레븐랩스 보유 보이스 목록</span>
              </h2>
              {routing.elevenLabsVoiceName && (
                <span className="text-[11px] px-2.5 py-1 rounded-xl bg-violet-500/12 text-violet-700 dark:text-violet-200 font-semibold">
                  전역 일레븐랩스 · {routing.elevenLabsVoiceName}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--kora-text-muted)]">
              API 키로 계정 보이스를 불러와 0크레딧 무료 WAV 샘플로 저장하거나, 클릭 한 번으로 채팅 실시간 발화에 바로 장착합니다.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="password"
              value={elApiKey}
              onChange={(e) => setElApiKey(e.target.value)}
              placeholder="일레븐랩스 API 키 입력"
              className="kora-input sm:col-span-5 min-h-[44px] px-3 rounded-xl text-xs"
            />
            <select
              aria-label="일레븐랩스 모델 선택"
              value={normalizeElevenLabsModel(routing.elevenLabsModelId)}
              onChange={(e) =>
                void updateRoutingPatch({
                  elevenLabsModelId: e.target.value as RonaElevenLabsModelChoice,
                })
              }
              className="kora-input sm:col-span-4 min-h-[44px] px-2.5 rounded-xl text-xs"
            >
              {ELEVENLABS_MODEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={elVoicesLoading}
              onClick={() => void loadElevenLabsVoices({ forceRefresh: true })}
              className="kora-btn-primary sm:col-span-3 min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              {elVoicesLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>목록 불러오기</span>
            </button>
          </div>

          {elVoices.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--kora-surface-2)] border border-[var(--kora-border)]">
                  <button
                    type="button"
                    onClick={() => setElFilterTab('custom')}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                      elFilterTab === 'custom' ? 'kora-btn-primary' : 'text-[var(--kora-text-secondary)]'
                    }`}
                  >
                    내 보유·복제 · {elCustomCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => setElFilterTab('all')}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                      elFilterTab === 'all' ? 'kora-btn-primary' : 'text-[var(--kora-text-secondary)]'
                    }`}
                  >
                    전체 · {elVoices.length}
                  </button>
                </div>

                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-4 h-4 text-[var(--kora-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={elSearchQuery}
                    onChange={(e) => setElSearchQuery(e.target.value)}
                    placeholder="보이스 이름 검색"
                    className="kora-input w-full min-h-[44px] pl-9 pr-3 rounded-xl text-xs"
                  />
                </div>
              </div>

              {filteredElVoices.length === 0 ? (
                <div className="kora-glass-tile rounded-2xl p-5 text-center text-xs text-[var(--kora-text-muted)]">
                  조건에 맞는 보이스가 없습니다. 전체 탭이나 검색어를 확인해 주세요.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-0.5">
                  {filteredElVoices.map((v) => {
                    const isEquipped =
                      routing.ttsProvider === 'elevenlabs_direct' &&
                      (selectedCharacter
                        ? activeProfile.mode === 'elevenlabs_direct' && activeProfile.elevenLabsVoiceId === v.voiceId
                        : routing.elevenLabsVoiceId === v.voiceId);
                    const isPlayingThis = elPlayingVoiceId === v.voiceId;
                    const isCloningThis = elCloningVoiceId === v.voiceId;

                    return (
                      <div
                        key={v.voiceId}
                        className={`rounded-2xl border p-3.5 space-y-2.5 ${
                          isEquipped ? 'border-violet-500/60 bg-violet-500/10' : 'kora-glass-tile'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-[var(--kora-text)] truncate">
                                {v.name}
                              </span>
                              <span
                                className={`text-[10.5px] px-2 py-0.5 rounded-md font-semibold ${
                                  v.isCustom
                                    ? 'bg-violet-500/15 text-violet-700 dark:text-violet-200'
                                    : 'bg-slate-500/15 text-[var(--kora-text-muted)]'
                                }`}
                              >
                                {formatVoiceCategoryLabel(v.category, v.isCustom)}
                              </span>
                              {isEquipped && (
                                <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 font-bold">
                                  실시간 장착됨
                                </span>
                              )}
                            </div>
                            {v.description && (
                              <p className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                                {v.description}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => void handlePreviewElevenLabsVoice(v)}
                            className="kora-btn-glass min-h-[44px] min-w-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0"
                            title="샘플 미리듣기"
                          >
                            {isPlayingThis ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5" />}
                            <span>{isPlayingThis ? '정지' : '듣기'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={isCloningThis}
                            onClick={() => void handleExtractFreeWavSample(v)}
                            className="kora-btn-glass min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 border-sky-500/35 text-sky-700 dark:text-sky-200"
                          >
                            {isCloningThis ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <CloudDownload className="w-4 h-4" />
                            )}
                            <span>무료 샘플 추출 · WAV 저장</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleEquipElevenLabsRealtime(v)}
                            className="kora-btn-primary min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                          >
                            <Radio className="w-4 h-4" />
                            <span>실시간 장착 · 크레딧 사용</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Collapsible History ID Pull */}
          <div className="rounded-2xl border border-[var(--kora-border)] bg-[var(--kora-surface-2)] p-3 space-y-2">
            <button
              type="button"
              onClick={() => setPullOpen((v) => !v)}
              className="w-full min-h-[40px] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--kora-text)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <CloudDownload className="w-4 h-4 text-violet-500" />
                <span>기록 ID 또는 보이스 ID로 직접 무료 샘플 추출</span>
              </span>
              {pullOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {pullOpen && (
              <div className="pt-2 space-y-2.5 border-t border-[var(--kora-border)]">
                <p className="text-[11.5px] text-[var(--kora-text-muted)]">
                  이미 생성된 기록의 원본 오디오와 대본을 0크레딧으로 받아 구역 1 보관함에 WAV 파일로 저장합니다.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={elHistoryId}
                    onChange={(e) => setElHistoryId(e.target.value)}
                    placeholder="기록 ID"
                    className="kora-input min-h-[44px] px-3 rounded-xl text-xs"
                  />
                  <input
                    type="text"
                    value={elVoiceId}
                    onChange={(e) => setElVoiceId(e.target.value)}
                    placeholder="보이스 ID"
                    className="kora-input min-h-[44px] px-3 rounded-xl text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={pullBusy}
                    onClick={() => void handlePullElevenLabsById()}
                    className="kora-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {pullBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
                    <span>무료 WAV 저장</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ==================== ZONE 3: OFFLINE SPEAKERS & MODEL PACKS ==================== */}
        <section ref={zone3Ref} className="kora-surface rounded-[22px] p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[var(--kora-text)] flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-bold">
                  구역 3
                </span>
                <span>오프라인 기본 한국어 화자 10종 및 음성 모델 팩</span>
              </h2>
              <button
                type="button"
                onClick={() => void handleUseOfflineDefaultSpeaker(activeSpeakerId)}
                className="kora-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>오프라인 기본 음성으로 사용</span>
              </button>
            </div>
            <p className="text-xs text-[var(--kora-text-muted)]">
              Supertonic-3와 한국어 음성 인식 모델을 사용해 인터넷과 크레딧 없이 작동하는 무료 기본 화자 10종과 모델 설치 구역입니다.
            </p>
          </div>

          {/* 10 Offline Speakers */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {SPEAKER_OPTIONS.map((sp) => {
              const selected = activeSpeakerId === sp.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => void handleUseOfflineDefaultSpeaker(sp.id)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition ${
                    selected
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                      : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                  }`}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>

          {/* Collapsible Advanced Routing & Reading Scope */}
          <div className="rounded-2xl border border-[var(--kora-border)] bg-[var(--kora-surface-2)] p-3.5 space-y-3">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="w-full min-h-[40px] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--kora-text)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-sky-500" />
                <span>세부 음성 엔진 · 대사 읽기 범위 설정</span>
              </span>
              {advancedOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {advancedOpen && (
              <div className="pt-3 border-t border-[var(--kora-border)] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">음성 인식 엔진</span>
                    <select
                      aria-label="음성 인식 엔진"
                      value={routing.sttProvider}
                      onChange={(e) =>
                        void updateRoutingPatch({ sttProvider: e.target.value as RonaVoiceSttProvider })
                      }
                      className="kora-input w-full min-h-[44px] px-3 rounded-xl text-xs"
                    >
                      {STT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">음성 합성 엔진</span>
                    <select
                      aria-label="음성 합성 엔진"
                      value={routing.ttsProvider}
                      onChange={(e) =>
                        void updateRoutingPatch({ ttsProvider: e.target.value as RonaVoiceTtsProvider })
                      }
                      className="kora-input w-full min-h-[44px] px-3 rounded-xl text-xs"
                    >
                      {TTS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">대사 읽기 범위</span>
                    <select
                      aria-label="전역 대사 읽기 범위"
                      value={globalReadingScope}
                      onChange={(e) => {
                        const next = fromReadingScopeValue(e.target.value as ReadingScopeValue);
                        void updateRoutingPatch({
                          readNarrationByDefault: next.readNarration,
                          quoteFilter: next.quoteFilter,
                        });
                      }}
                      className="kora-input w-full min-h-[44px] px-3 rounded-xl text-xs"
                    >
                      {READING_SCOPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                      합성 정밀도 단계 · {routing.supertonicSteps}스텝
                    </span>
                    <input
                      type="range"
                      min={4}
                      max={12}
                      step={1}
                      value={routing.supertonicSteps}
                      onChange={(e) => void updateRoutingPatch({ supertonicSteps: Number(e.target.value) })}
                      className="w-full h-11 accent-sky-500"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--kora-text-secondary)]">
                  <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={routing.enabled}
                      onChange={(e) => void updateRoutingPatch({ enabled: e.target.checked })}
                      className="w-4 h-4 accent-sky-500"
                    />
                    <span>음성 기능 사용</span>
                  </label>
                  <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={routing.autoPlayAssistantReplies}
                      onChange={(e) => void updateRoutingPatch({ autoPlayAssistantReplies: e.target.checked })}
                      className="w-4 h-4 accent-sky-500"
                    />
                    <span>어시스턴트 답변 자동 낭독</span>
                  </label>
                  <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={routing.koreanLanguageLock}
                      onChange={(e) => void updateRoutingPatch({ koreanLanguageLock: e.target.checked })}
                      className="w-4 h-4 accent-sky-500"
                    />
                    <span>한국어 우선 인식 잠금</span>
                  </label>
                </div>

                {routing.ttsProvider === 'pc_external_clone' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--kora-border)]">
                    <input
                      type="text"
                      value={routing.externalCloneApiUrl}
                      onChange={(e) => void updateRoutingPatch({ externalCloneApiUrl: e.target.value })}
                      placeholder="외부 복제 음성 서버 주소"
                      className="kora-input sm:col-span-2 min-h-[44px] px-3 rounded-xl text-xs"
                    />
                    <select
                      aria-label="외부 복제 서버 형식"
                      value={routing.externalCloneApiFormat}
                      onChange={(e) =>
                        void updateRoutingPatch({
                          externalCloneApiFormat: e.target.value as RonaExternalCloneApiFormat,
                        })
                      }
                      className="kora-input min-h-[44px] px-2.5 rounded-xl text-xs"
                    >
                      <option value="openai_speech">OpenAI 호환</option>
                      <option value="gpt_sovits_v2">GPT-SoVITS v2</option>
                      <option value="cosyvoice">CosyVoice</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PC Server Voice Models */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--kora-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-[var(--kora-text)]">
                  PC 서버 한국어 음성 모델 팩
                </h3>
                <p className="text-[11px] text-[var(--kora-text-muted)]">
                  ZONOS3-Mini · Supertonic-3 한국어 · Qwen3-ASR · Zipformer 한국어
                </p>
              </div>
              {catalog?.pcAllowed && missingPcRecommended.length > 0 && !pcInstallStatus?.running && (
                <button
                  type="button"
                  disabled={pcInstalling}
                  onClick={() => void handleInstallPc(missingPcRecommended)}
                  className="kora-btn-primary min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>추천 묶음 설치</span>
                </button>
              )}
            </div>

            {pcInstallStatus?.running && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-3 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-sky-700 dark:text-sky-300">
                  <span className="truncate font-medium">
                    {pcInstallStatus.message || `${pcInstallStatus.artifactName || '모델'} 설치 중`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold tabular-nums">{pcInstallStatus.percent}%</span>
                    <button
                      type="button"
                      onClick={() => void handleCancelPcInstall()}
                      className="text-rose-500 hover:underline inline-flex items-center gap-0.5 min-h-[32px]"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>취소</span>
                    </button>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-sky-950/15 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all"
                    style={{ width: `${Math.max(3, Math.min(100, pcInstallStatus.percent))}%` }}
                  />
                </div>
              </div>
            )}

            {!catalog?.pcAllowed ? (
              <div className="kora-glass-tile rounded-2xl px-3.5 py-3 text-xs text-[var(--kora-text-muted)]">
                {status?.externalCloudIsolated
                  ? '외부 API 격리 모드에서는 로컬 PC 서버 연결이 자동으로 차단됩니다.'
                  : '연결된 PC 서버가 없습니다. 설정에서 PC 서버를 연결하면 PC 음성 모델을 원탭으로 설치할 수 있습니다.'}
              </div>
            ) : pcArtifacts.length === 0 ? (
              <div className="kora-glass-tile rounded-2xl px-3.5 py-3 text-xs text-[var(--kora-text-muted)]">
                PC 서버에서 음성 모델 목록을 불러오지 못했습니다. PC 서버 실행 상태를 확인해 주세요.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pcArtifacts.map((item) => (
                  <div
                    key={item.id}
                    className="kora-glass-tile flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--kora-text)] truncate">{item.name}</div>
                      <div className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                        {item.sizeHint || formatBytes(item.sizeBytes)}
                        {item.description ? ` · ${item.description}` : ''}
                      </div>
                    </div>
                    {item.installed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span>설치됨</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(pcInstallStatus?.running) || pcInstalling}
                        onClick={() => void handleInstallPc([item.id])}
                        className="kora-btn-glass min-h-[44px] px-3.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-45"
                      >
                        설치
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mobile On-Device Voice Models */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--kora-border)]">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--kora-text)]">
                모바일 온디바이스 한국어 음성 모델
              </h3>
              <p className="text-[11px] text-[var(--kora-text-muted)]">
                인터넷 없이 기기 안에서 직접 실행되는 한국어 음성 인식 4종 및 Supertonic-3 합성 모델
              </p>
            </div>

            {(status?.androidDownload?.active || androidInstallingId) && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <span className="truncate font-medium">
                    {status?.androidDownload?.modelId || androidInstallingId} 내려받는 중
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold tabular-nums">
                      {status?.androidDownload?.percent ?? 0}%
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCancelAndroidInstall()}
                      className="text-rose-500 hover:underline inline-flex items-center gap-0.5 min-h-[32px]"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>취소</span>
                    </button>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-emerald-950/15 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{
                      width: `${Math.max(3, Math.min(100, status?.androidDownload?.percent ?? 0))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {!catalog?.androidAllowed ? (
              <div className="kora-glass-tile rounded-2xl px-3.5 py-3 text-xs text-[var(--kora-text-muted)]">
                온디바이스 모바일 음성 모델은 안드로이드 기기에서 원탭으로 내려받아 오프라인으로 실행할 수 있습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {androidModels.map((m) => (
                  <div
                    key={m.id}
                    className="kora-glass-tile flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--kora-text)] truncate">{m.name}</div>
                      <div className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                        {m.sizeHint || formatBytes(m.sizeBytes)}
                        {m.description ? ` · ${m.description}` : ''}
                      </div>
                    </div>
                    {m.installed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span>설치됨</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(androidInstallingId || status?.androidDownload?.active)}
                        onClick={() => void handleInstallAndroid(m.id)}
                        className="kora-btn-glass min-h-[44px] px-3.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-45 inline-flex items-center gap-1"
                      >
                        {androidInstallingId === m.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>설치</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom-Center Fixed Floating Toast Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,36rem)] pointer-events-auto"
        >
          <div
            className={`rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 text-xs sm:text-sm font-medium ${
              toast.isError
                ? 'border-rose-400/70 bg-rose-600 text-white'
                : 'border-sky-400/50 bg-slate-900/95 text-white dark:bg-slate-800/95'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {toast.isError ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-sky-300 shrink-0" />
              )}
              <span className="min-w-0 break-all leading-snug">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="min-h-[36px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold shrink-0"
            >
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
