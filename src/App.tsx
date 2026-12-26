import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Download,
  Loader2,
  Mic,
  Play,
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

type StudioTab = 'cloning' | 'models';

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
  { value: 'pc_zonos3_clone', label: 'PC ZONOS3-Mini 복제 음성' },
  { value: 'pc_supertonic3_ko', label: 'PC Supertonic-3 한국어' },
  { value: 'pc_external_clone', label: 'PC 외부 복제 서버' },
  { value: 'ondevice_supertonic3_ko', label: '모바일 Supertonic-3 한국어' },
  { value: 'elevenlabs_direct', label: 'ElevenLabs 직접 합성' },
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

  const [tab, setTab] = useState<StudioTab>('cloning');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [status, setStatus] = useState<RonaVoiceStatusSnapshot | null>(null);
  const [catalog, setCatalog] = useState<RonaVoiceCatalogSnapshot | null>(null);
  const [routing, setRouting] = useState<RonaVoiceRoutingConfig>(DEFAULT_ROUTING);
  const [pcVoices, setPcVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [localVoices, setLocalVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [pcBankReady, setPcBankReady] = useState(false);
  const [characters, setCharacters] = useState<RonaVoiceCharacterItem[]>([]);
  const [selectedCharId, setSelectedCharId] = useState<string>('');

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
  const [elVoicesError, setElVoicesError] = useState<string | null>(null);
  const [elFilterTab, setElFilterTab] = useState<'custom' | 'all'>('custom');
  const [elSearchQuery, setElSearchQuery] = useState('');
  const [elPlayingVoiceId, setElPlayingVoiceId] = useState<string | null>(null);
  const [elCloningVoiceId, setElCloningVoiceId] = useState<string | null>(null);

  // Sample & model ops
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [sampleText, setSampleText] = useState<string>(loadInitialPreviewSample);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [playingBankId, setPlayingBankId] = useState<string | null>(null);
  const [androidInstallingId, setAndroidInstallingId] = useState<string | null>(null);
  const [pcInstalling, setPcInstalling] = useState(false);

  const selectedCharacter = useMemo(
    () => characters.find((c) => c.id === selectedCharId) || characters[0] || null,
    [characters, selectedCharId]
  );

  const activeProfile: RonaCharacterVoiceProfile = selectedCharacter?.voiceProfile ?? { mode: 'inherit' };

  const syncTheme = useCallback(async () => {
    try {
      const info = await window.rona?.info?.get?.();
      if (info?.theme) {
        document.documentElement.classList.toggle('dark', info.theme === 'dark');
      }
      const lp = info?.launchPayload as { tab?: string; characterId?: string } | undefined;
      if (lp?.tab === 'models') setTab('models');
      else if (lp?.tab === 'cloning') setTab('cloning');
      if (lp?.characterId) setSelectedCharId(lp.characterId);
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
          setElVoicesError('ElevenLabs API 키를 먼저 입력해 주세요.');
        }
        return;
      }
      setElVoicesLoading(true);
      setElVoicesError(null);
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
          setNotice(
            customCount > 0
              ? `보유·복제 보이스 ${customCount}개를 포함해 총 ${list.length}개 보이스를 불러왔습니다.`
              : `총 ${list.length}개 ElevenLabs 보이스를 불러왔습니다.`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'ElevenLabs 보이스 목록을 불러오지 못했습니다.';
        setElVoicesError(msg);
        if (!opts?.silent) setNotice(msg);
      } finally {
        setElVoicesLoading(false);
      }
    },
    [elApiKey, routing.elevenLabsApiKey]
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

  // Poll install progress while PC or Android download is active
  const pcDownloadRunning = Boolean(status?.pcInstallStatus?.running || catalog?.pcInstallStatus?.running);
  const androidDownloadRunning = Boolean(status?.androidDownload?.active || androidInstallingId);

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
        sampleDebounceRef.current = null;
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

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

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
      showNotice(err instanceof Error ? err.message : '음성 라우팅 저장에 실패했습니다.');
    }
  };

  const persistPreviewSample = useCallback(
    (rawText: string) => {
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
    },
    []
  );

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
      showNotice(err instanceof Error ? err.message : '캐릭터 음성 저장에 실패했습니다.');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setConditioningBusy(true);
    setNotice(null);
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
      showNotice(`음성 정제 완료 · ${conditioned.durationSec.toFixed(1)}초 · 44.1kHz 모노 WAV 준비됨`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '음성 파일을 불러오지 못했습니다.');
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
      showNotice(`구간 다듬기 완료 · ${next.durationSec.toFixed(1)}초`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '구간 다듬기에 실패했습니다.');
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
        });
      }
      setStaged(null);
      setStagedPromptText('');
      rawBufferRef.current = null;
      await refreshAll(true);
      showNotice(
        res.pcVoiceId
          ? 'PC 보이스 뱅크와 기기에 영구 등록되었습니다.'
          : '기기 보이스 뱅크에 영구 등록되었습니다.'
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '보이스 등록에 실패했습니다.');
    } finally {
      setRegisterBusy(false);
    }
  };

  const handleEquipElevenLabsVoice = async (voice: RonaElevenLabsAccountVoice) => {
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
        });
        const routingPatch: Partial<RonaVoiceRoutingConfig> = {};
        if (apiKey && apiKey !== routing.elevenLabsApiKey) {
          routingPatch.elevenLabsApiKey = apiKey;
        }
        if (!routing.elevenLabsVoiceId) {
          routingPatch.elevenLabsVoiceId = voice.voiceId;
          routingPatch.elevenLabsVoiceName = voice.name;
        }
        if (Object.keys(routingPatch).length > 0) {
          await updateRoutingPatch(routingPatch);
        }
        showNotice(`${selectedCharacter.name} 캐릭터에 "${voice.name}" 보이스를 장착했습니다.`);
      } else {
        await updateRoutingPatch({
          ttsProvider: 'elevenlabs_direct',
          elevenLabsApiKey: apiKey,
          elevenLabsVoiceId: voice.voiceId,
          elevenLabsVoiceName: voice.name,
          elevenLabsModelId: modelId,
        });
        showNotice(`전역 기본 보이스로 "${voice.name}" 보이스를 장착했습니다.`);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '보이스 장착에 실패했습니다.');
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
        showNotice(res.error);
      }
      setElPlayingVoiceId(null);
    } catch (err) {
      setElPlayingVoiceId(null);
      showNotice(err instanceof Error ? err.message : '보이스 미리듣기에 실패했습니다.');
    }
  };

  const handleCloneElevenLabsVoice = async (voice: RonaElevenLabsAccountVoice) => {
    if (!window.rona?.voice) return;
    const apiKey = elApiKey.trim() || routing.elevenLabsApiKey;
    if (!apiKey) {
      showNotice('ElevenLabs API 키를 입력해 주세요.');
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
      if (!res.ok) throw new Error(res.error || '로컬 복제 저장에 실패했습니다.');
      if (selectedCharacter && activeProfile.elevenLabsVoiceId === voice.voiceId) {
        await updateSelectedCharacterProfile({
          voiceBankId: res.pcVoiceId || activeProfile.voiceBankId,
          localVoiceBlobId: res.localId || activeProfile.localVoiceBlobId,
          elevenLabsVoiceId: res.elevenLabsVoiceId || voice.voiceId,
          sampleLabel: res.name || voice.name,
        });
      }
      await refreshAll(true);
      showNotice(res.message || `"${voice.name}" 보이스를 로컬 복제 뱅크에 저장했습니다.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '로컬 복제 저장에 실패했습니다.');
    } finally {
      setElCloningVoiceId(null);
    }
  };

  const handlePullElevenLabs = async () => {
    if (!window.rona?.voice) return;
    const apiKey = elApiKey.trim();
    const historyItemId = elHistoryId.trim();
    const voiceId = elVoiceId.trim();
    if (!apiKey) {
      showNotice('ElevenLabs API 키를 입력해 주세요.');
      return;
    }
    if (!historyItemId && !voiceId) {
      showNotice('기록 ID 또는 보이스 ID를 입력해 주세요.');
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
        name: selectedCharacter ? `${selectedCharacter.name} 보이스` : 'ElevenLabs 보이스',
      });
      if (!res.ok) throw new Error(res.error || 'ElevenLabs 가져오기에 실패했습니다.');
      if (selectedCharacter && (res.localId || res.pcVoiceId || res.voiceId)) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: res.pcVoiceId || (pcBankReady ? res.voiceId : undefined),
          localVoiceBlobId: res.localId || (!pcBankReady ? res.voiceId : undefined),
          sampleLabel: res.name || 'ElevenLabs 보이스',
          elevenLabsVoiceId: res.elevenLabsVoiceId || voiceId || undefined,
        });
      }
      setElHistoryId('');
      await refreshAll(true);
      showNotice(res.message || 'ElevenLabs 원본 음성과 대본을 보이스 뱅크에 영구 저장했습니다.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'ElevenLabs 가져오기에 실패했습니다.');
    } finally {
      setPullBusy(false);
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
      showNotice('로컬 보이스를 PC 서버 보이스 뱅크로 동기화했습니다.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'PC 동기화에 실패했습니다.');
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
      showNotice(err instanceof Error ? err.message : '샘플 재생에 실패했습니다.');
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
      showNotice(`"${entry.name}" 보이스를 삭제했습니다.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '삭제에 실패했습니다.');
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
        showNotice(res.error);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '한국어 샘플 미리듣기에 실패했습니다.');
    } finally {
      setPreviewPlaying(false);
    }
  };

  const handleInstallPc = async (ids: string[]) => {
    if (!window.rona?.voice || ids.length === 0) return;
    setPcInstalling(true);
    setNotice(null);
    try {
      const res = await window.rona.voice.installModel({ target: 'pc', ids });
      if (!res.ok && res.error) {
        showNotice(res.error);
        setPcInstalling(false);
      }
      await refreshAll(true);
    } catch (err) {
      setPcInstalling(false);
      showNotice(err instanceof Error ? err.message : 'PC 음성 모델 설치 요청에 실패했습니다.');
    }
  };

  const handleCancelPcInstall = async () => {
    if (!window.rona?.voice) return;
    try {
      await window.rona.voice.cancelInstall({ target: 'pc' });
      setPcInstalling(false);
      await refreshAll(true);
      showNotice('PC 모델 설치를 취소했습니다.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '설치 취소에 실패했습니다.');
    }
  };

  const handleInstallAndroid = async (modelId: string) => {
    if (!window.rona?.voice) return;
    setAndroidInstallingId(modelId);
    setNotice(null);
    try {
      const res = await window.rona.voice.installModel({ target: 'android', modelId });
      if (!res.ok && res.error) {
        showNotice(res.error);
      } else {
        showNotice('온디바이스 한국어 음성 모델 설치를 완료했습니다.');
      }
      await refreshAll(true);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '모바일 모델 설치에 실패했습니다.');
    } finally {
      setAndroidInstallingId(null);
    }
  };

  const handleCancelAndroidInstall = async () => {
    if (!window.rona?.voice) return;
    try {
      await window.rona.voice.cancelInstall({ target: 'android' });
      setAndroidInstallingId(null);
      await refreshAll(true);
      showNotice('모바일 모델 다운로드를 취소했습니다.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '취소에 실패했습니다.');
    }
  };

  const pcArtifacts = catalog?.pcArtifacts || [];
  const androidModels = catalog?.androidModels || status?.sherpaStatus?.models || [];
  const missingPcRecommended = pcArtifacts.filter((a) => a.recommended && !a.installed).map((a) => a.id);
  const pcInstallStatus = status?.pcInstallStatus || catalog?.pcInstallStatus || null;
  const dedupedLocalVoices = localVoices.filter(
    (lv) => !lv.pcVoiceId || !pcVoices.some((pv) => pv.id === lv.pcVoiceId)
  );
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
  const characterReadingScope: 'inherit' | ReadingScopeValue =
    (activeProfile.quoteFilter === undefined || activeProfile.quoteFilter === 'inherit') &&
    activeProfile.readNarration === undefined
      ? 'inherit'
      : toReadingScopeValue(
          activeProfile.readNarration ?? routing.readNarrationByDefault,
          activeProfile.quoteFilter === 'inherit' ? 'none' : activeProfile.quoteFilter
        );

  return (
    <div className="h-full overflow-y-auto px-3.5 sm:px-6 pt-3 pb-16">
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Header Card */}
        <section className="kora-surface rounded-[22px] p-4 sm:p-5 space-y-3.5">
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
                  한국어 음성 복제 · 보이스 뱅크 · PC 및 온디바이스 음성 모델 관리
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll()}
              className="kora-btn-glass h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--kora-surface-2)] border border-[var(--kora-border)]">
            <button
              type="button"
              onClick={() => setTab('cloning')}
              className={`h-9 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                tab === 'cloning' ? 'kora-btn-primary' : 'text-[var(--kora-text-secondary)]'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">보이스 클로닝 · 보이스 뱅크</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('models')}
              className={`h-9 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                tab === 'models' ? 'kora-btn-primary' : 'text-[var(--kora-text-secondary)]'
              }`}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">한국어 음성 모델 팩</span>
            </button>
          </div>

          {notice && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-700 dark:text-sky-200 flex items-center justify-between gap-2">
              <span className="min-w-0 flex-1">{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-[11px] font-medium opacity-75 hover:opacity-100 shrink-0"
              >
                닫기
              </button>
            </div>
          )}
        </section>

        {/* ==================== TAB 1: VOICE CLONING & VOICE BANK ==================== */}
        {tab === 'cloning' && (
          <div className="space-y-4">
            {/* Character selector + quick preview */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <User className="w-4 h-4 text-sky-500 shrink-0" />
                  <h2 className="text-sm font-semibold text-[var(--kora-text)]">
                    캐릭터별 목소리 매핑
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePreviewSpeak()}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    previewPlaying
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/35'
                      : 'kora-btn-primary'
                  }`}
                >
                  {previewPlaying ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{previewPlaying ? '미리듣기 중지' : '한국어 샘플 미리듣기'}</span>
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
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 shrink-0 transition ${
                          active
                            ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                            : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                        }`}
                      >
                        {ch.avatar ? (
                          <img
                            src={ch.avatar}
                            alt={ch.name}
                            className="w-5 h-5 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <User className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        )}
                        <span className="max-w-[120px] truncate">{ch.name}</span>
                        {ch.voiceProfile?.sampleLabel && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-300">
                            {ch.voiceProfile.sampleLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[var(--kora-text-muted)]">
                  등록된 캐릭터가 아직 없습니다. 보이스 뱅크에 목소리를 먼저 등록해 둘 수 있습니다.
                </p>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                    발음 테스트 문장 · 수정 시 자동 저장
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PREVIEW_SAMPLE_PRESETS.map((preset) => {
                      const activePreset = sampleText.trim() === preset.text;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectPreviewPreset(preset.text)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition ${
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
                  rows={3}
                  value={sampleText}
                  onChange={(e) => handleSampleTextChange(e.target.value)}
                  onBlur={() => persistPreviewSample(sampleText)}
                  placeholder="미리듣기할 한국어 테스트 문장을 입력하세요"
                  className="kora-input w-full px-3 py-2 rounded-xl text-xs leading-relaxed resize-y"
                />
              </div>

              {selectedCharacter && (
                <div className="space-y-3 pt-1 border-t border-[var(--kora-border)]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                        음성 방식
                      </span>
                      <select
                        aria-label="캐릭터 음성 방식"
                        value={activeProfile.mode}
                        onChange={(e) =>
                          void updateSelectedCharacterProfile({
                            mode: e.target.value as RonaCharacterVoiceProfile['mode'],
                          })
                        }
                        className="kora-input w-full h-9 px-2.5 rounded-xl text-xs"
                      >
                        <option value="inherit">전역 기본 따르기</option>
                        <option value="cloned_voice">등록된 복제 보이스</option>
                        <option value="preset_voice">한국어 프리셋 화자</option>
                        <option value="elevenlabs_direct">ElevenLabs 직접 합성</option>
                      </select>
                    </label>

                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                        이 캐릭터 읽기 범위
                      </span>
                      <select
                        aria-label="이 캐릭터 읽기 범위"
                        value={characterReadingScope}
                        onChange={(e) => {
                          const val = e.target.value as 'inherit' | ReadingScopeValue;
                          if (val === 'inherit') {
                            void updateSelectedCharacterProfile({
                              quoteFilter: 'inherit',
                              readNarration: undefined,
                            });
                          } else {
                            const next = fromReadingScopeValue(val);
                            void updateSelectedCharacterProfile({
                              readNarration: next.readNarration,
                              quoteFilter: next.quoteFilter,
                            });
                          }
                        }}
                        className="kora-input w-full h-9 px-2.5 rounded-xl text-xs"
                      >
                        <option value="inherit">전역 설정 따르기</option>
                        {READING_SCOPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                        Supertonic-3 한국어 화자
                      </span>
                      <select
                        aria-label="한국어 화자 선택"
                        value={activeProfile.supertonicSpeakerId ?? routing.supertonicSpeakerId}
                        onChange={(e) =>
                          void updateSelectedCharacterProfile({
                            mode: activeProfile.mode === 'inherit' ? 'preset_voice' : activeProfile.mode,
                            supertonicSpeakerId: Number(e.target.value),
                          })
                        }
                        className="kora-input w-full h-9 px-2.5 rounded-xl text-xs"
                      >
                        {SPEAKER_OPTIONS.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                        말하기 속도 · {(activeProfile.speed ?? 1.0).toFixed(2)}x
                      </span>
                      <input
                        type="range"
                        min={0.7}
                        max={1.5}
                        step={0.05}
                        value={activeProfile.speed ?? 1.0}
                        onChange={(e) =>
                          void updateSelectedCharacterProfile({ speed: Number(e.target.value) })
                        }
                        className="w-full h-9 accent-sky-500"
                      />
                    </label>
                  </div>

                  {activeProfile.mode === 'elevenlabs_direct' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={activeProfile.elevenLabsVoiceId || ''}
                        onChange={(e) =>
                          void updateSelectedCharacterProfile({ elevenLabsVoiceId: e.target.value })
                        }
                        placeholder="ElevenLabs 보이스 ID"
                        className="kora-input h-9 px-3 rounded-xl text-xs"
                      />
                      <select
                        aria-label="ElevenLabs 모델 선택"
                        value={normalizeElevenLabsModel(activeProfile.elevenLabsModelId || routing.elevenLabsModelId)}
                        onChange={(e) =>
                          void updateSelectedCharacterProfile({
                            elevenLabsModelId: e.target.value as RonaElevenLabsModelChoice,
                          })
                        }
                        className="kora-input h-9 px-2.5 rounded-xl text-xs"
                      >
                        {ELEVENLABS_MODEL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--kora-text-secondary)]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeProfile.autoPlayReplies ?? false}
                        onChange={(e) =>
                          void updateSelectedCharacterProfile({ autoPlayReplies: e.target.checked })
                        }
                        className="accent-sky-500 w-4 h-4"
                      />
                      <span>이 캐릭터 답변 자동 음성 낭독</span>
                    </label>
                  </div>
                </div>
              )}
            </section>

            {/* ElevenLabs Account Voice Library */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kora-text)] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-violet-500" />
                    <span>ElevenLabs 보유 보이스 전체 목록</span>
                  </h2>
                  <p className="text-[11.5px] text-[var(--kora-text-muted)] mt-0.5">
                    API 키만 입력하면 계정의 복제·생성·보유 보이스를 자동으로 불러와 원탭으로 장착합니다.
                  </p>
                </div>
                {routing.elevenLabsVoiceName && (
                  <span className="text-[11px] px-2.5 py-1 rounded-xl bg-violet-500/12 text-violet-700 dark:text-violet-200 font-semibold">
                    전역 기본 · {routing.elevenLabsVoiceName}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="password"
                  value={elApiKey}
                  onChange={(e) => setElApiKey(e.target.value)}
                  placeholder="ElevenLabs API 키 입력"
                  className="kora-input sm:col-span-5 h-9 px-3 rounded-xl text-xs"
                />
                <select
                  aria-label="ElevenLabs 기본 모델 선택"
                  value={normalizeElevenLabsModel(routing.elevenLabsModelId)}
                  onChange={(e) =>
                    void updateRoutingPatch({
                      elevenLabsModelId: e.target.value as RonaElevenLabsModelChoice,
                    })
                  }
                  className="kora-input sm:col-span-4 h-9 px-2.5 rounded-xl text-xs"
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
                  className="kora-btn-primary sm:col-span-3 h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {elVoicesLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>보이스 목록 불러오기</span>
                </button>
              </div>

              {elVoicesError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {elVoicesError}
                </div>
              )}

              {elVoices.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--kora-surface-2)] border border-[var(--kora-border)]">
                      <button
                        type="button"
                        onClick={() => setElFilterTab('custom')}
                        className={`h-7 px-3 rounded-lg text-[11px] font-semibold transition ${
                          elFilterTab === 'custom'
                            ? 'kora-btn-primary'
                            : 'text-[var(--kora-text-secondary)]'
                        }`}
                      >
                        내 보유·복제 · {elCustomCount}
                      </button>
                      <button
                        type="button"
                        onClick={() => setElFilterTab('all')}
                        className={`h-7 px-3 rounded-lg text-[11px] font-semibold transition ${
                          elFilterTab === 'all'
                            ? 'kora-btn-primary'
                            : 'text-[var(--kora-text-secondary)]'
                        }`}
                      >
                        전체 · {elVoices.length}
                      </button>
                    </div>

                    <div className="relative flex-1 min-w-[180px] max-w-xs">
                      <Search className="w-3.5 h-3.5 text-[var(--kora-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={elSearchQuery}
                        onChange={(e) => setElSearchQuery(e.target.value)}
                        placeholder="보이스 이름 검색"
                        className="kora-input w-full h-8 pl-8 pr-3 rounded-xl text-xs"
                      />
                    </div>
                  </div>

                  {filteredElVoices.length === 0 ? (
                    <div className="kora-glass-tile rounded-2xl p-4 text-center text-xs text-[var(--kora-text-muted)]">
                      조건에 맞는 보이스가 없습니다. 전체 탭이나 검색어를 확인해 주세요.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
                      {filteredElVoices.map((v) => {
                        const equippedOnChar =
                          Boolean(selectedCharacter) &&
                          activeProfile.mode === 'elevenlabs_direct' &&
                          activeProfile.elevenLabsVoiceId === v.voiceId;
                        const equippedGlobal =
                          !selectedCharacter &&
                          routing.ttsProvider === 'elevenlabs_direct' &&
                          routing.elevenLabsVoiceId === v.voiceId;
                        const isEquipped = equippedOnChar || equippedGlobal;
                        const isPlayingThis = elPlayingVoiceId === v.voiceId;
                        const isCloningThis = elCloningVoiceId === v.voiceId;

                        return (
                          <div
                            key={v.voiceId}
                            className={`rounded-2xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
                              isEquipped ? 'border-sky-500/60 bg-sky-500/10' : 'kora-glass-tile'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-[var(--kora-text)] truncate">
                                  {v.name}
                                </span>
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${
                                    v.isCustom
                                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-200'
                                      : 'bg-slate-500/15 text-[var(--kora-text-muted)]'
                                  }`}
                                >
                                  {formatVoiceCategoryLabel(v.category, v.isCustom)}
                                </span>
                                {isEquipped && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-700 dark:text-sky-200 font-semibold">
                                    장착됨
                                  </span>
                                )}
                              </div>
                              {v.description && (
                                <p className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                                  {v.description}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handlePreviewElevenLabsVoice(v)}
                                className="kora-btn-glass h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                {isPlayingThis ? (
                                  <Square className="w-3 h-3 fill-current" />
                                ) : (
                                  <Play className="w-3 h-3" />
                                )}
                                <span>{isPlayingThis ? '정지' : '미리듣기'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleEquipElevenLabsVoice(v)}
                                className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 ${
                                  isEquipped ? 'kora-btn-glass text-sky-600 dark:text-sky-300' : 'kora-btn-primary'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                                <span>보이스 장착</span>
                              </button>
                              <button
                                type="button"
                                disabled={isCloningThis}
                                onClick={() => void handleCloneElevenLabsVoice(v)}
                                className="kora-btn-glass h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                {isCloningThis ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CloudDownload className="w-3 h-3" />
                                )}
                                <span>로컬 복제 저장</span>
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
                  className="w-full flex items-center justify-between gap-2 text-xs font-semibold text-[var(--kora-text)]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <CloudDownload className="w-4 h-4 text-violet-500" />
                    <span>기록 ID로 직접 복제 저장</span>
                  </span>
                  {pullOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {pullOpen && (
                  <div className="pt-2 space-y-2.5 border-t border-[var(--kora-border)]">
                    <p className="text-[11.5px] text-[var(--kora-text-muted)]">
                      기존 생성 기록의 오디오와 대본을 보이스 뱅크에 저장해 로컬 엔진으로 합성합니다.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={elHistoryId}
                        onChange={(e) => setElHistoryId(e.target.value)}
                        placeholder="기록 ID"
                        className="kora-input h-9 px-3 rounded-xl text-xs"
                      />
                      <input
                        type="text"
                        value={elVoiceId}
                        onChange={(e) => setElVoiceId(e.target.value)}
                        placeholder="보이스 ID"
                        className="kora-input h-9 px-3 rounded-xl text-xs"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={pullBusy}
                        onClick={() => void handlePullElevenLabs()}
                        className="kora-btn-primary h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {pullBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudDownload className="w-3.5 h-3.5" />}
                        <span>보이스 뱅크에 영구 저장</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* File Conditioning & Trimming */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kora-text)]">
                    외부 음성 파일 컨디셔닝 · 보이스 복제 등록
                  </h2>
                  <p className="text-[11.5px] text-[var(--kora-text-muted)] mt-0.5">
                    MP3, WAV, M4A, OGG, PCM 파일을 무설치 44.1kHz 모노로 정제하고 무음 제거·피크 정규화를 자동 적용합니다.
                  </p>
                </div>
                <div>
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
                    className="kora-btn-primary h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {conditioningBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>음성 파일 선택</span>
                  </button>
                </div>
              </div>

              {staged && (
                <div className="rounded-2xl border border-sky-500/35 bg-sky-500/[0.06] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span className="font-semibold text-[var(--kora-text)] truncate">{stagedFileName}</span>
                    <span className="text-[11px] text-[var(--kora-text-secondary)] tabular-nums">
                      정제 {staged.durationSec.toFixed(1)}초 · 원본 {staged.originalDurationSec.toFixed(1)}초 · 게인{' '}
                      {staged.gainDb >= 0 ? `+${staged.gainDb.toFixed(1)}` : staged.gainDb.toFixed(1)} dB
                    </span>
                  </div>

                  {/* Waveform bar preview */}
                  <div className="h-14 flex items-end gap-[2px] px-2.5 py-2 rounded-xl bg-slate-950/10 dark:bg-black/35">
                    {staged.waveformPeaks.map((pk, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-full bg-sky-500/85 dark:bg-sky-400/85 min-h-[3px]"
                        style={{ height: `${Math.max(8, Math.min(100, Math.round(pk * 135)))}%` }}
                      />
                    ))}
                  </div>

                  {/* 3~15s trimming sliders */}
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
                      className="kora-input h-9 px-3 rounded-xl text-xs"
                    />
                    <input
                      type="text"
                      value={stagedPromptText}
                      onChange={(e) => setStagedPromptText(e.target.value)}
                      placeholder="한국어 대본 · 비워두면 자동 전사"
                      className="kora-input h-9 px-3 rounded-xl text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleStagedPlayback}
                        className="kora-btn-glass h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {stagedPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3" />}
                        <span>{stagedPlaying ? '정지' : '정제본 듣기'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={conditioningBusy}
                        onClick={() => void handleReconditionTrim()}
                        className="kora-btn-glass h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Scissors className="w-3 h-3" />
                        <span>구간 다시 다듬기</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={registerBusy}
                      onClick={() => void handleRegisterStagedVoice()}
                      className="kora-btn-primary h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {registerBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>{selectedCharacter ? '등록 후 캐릭터에 적용' : '보이스 뱅크에 등록'}</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Registered Voice Bank */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--kora-text)]">
                  등록된 보이스 뱅크 · {pcVoices.length + dedupedLocalVoices.length}개
                </h2>
                <button
                  type="button"
                  onClick={() => void refreshAll(true)}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>갱신</span>
                </button>
              </div>

              {pcVoices.length === 0 && dedupedLocalVoices.length === 0 ? (
                <div className="kora-glass-tile rounded-2xl p-6 text-center text-xs text-[var(--kora-text-muted)]">
                  아직 등록된 복제 보이스가 없습니다. 위에서 음성 파일을 선택하거나 ElevenLabs 기록에서 가져와 보세요.
                </div>
              ) : (
                <div className="space-y-2">
                  {pcVoices.map((v) => {
                    const selected =
                      Boolean(selectedCharacter) &&
                      activeProfile.mode === 'cloned_voice' &&
                      activeProfile.voiceBankId === v.id;
                    return (
                      <div
                        key={`pc-${v.id}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border text-xs ${
                          selected
                            ? 'border-sky-500/60 bg-sky-500/10'
                            : 'kora-glass-tile'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void updateSelectedCharacterProfile({
                              mode: 'cloned_voice',
                              voiceBankId: v.id,
                              elevenLabsVoiceId: v.elevenLabsVoiceId || activeProfile.elevenLabsVoiceId,
                              sampleLabel: v.name,
                              promptText: v.promptText,
                            })
                          }
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="font-semibold text-[var(--kora-text)] truncate">
                            {v.name} · {(v.durationSec ?? 0).toFixed(1)}초 · PC 보관
                          </div>
                          {v.promptText && (
                            <div className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                              {v.promptText}
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handlePlayBankSample(v)}
                            className="kora-btn-glass h-8 w-8 rounded-xl inline-flex items-center justify-center"
                            title="원본 샘플 듣기"
                          >
                            {playingBankId === v.id ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBankVoice(v)}
                            className="kora-btn-glass h-8 w-8 rounded-xl inline-flex items-center justify-center text-rose-500"
                            title="보이스 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {dedupedLocalVoices.map((lv) => {
                    const selected =
                      Boolean(selectedCharacter) &&
                      activeProfile.mode === 'cloned_voice' &&
                      activeProfile.localVoiceBlobId === lv.id;
                    return (
                      <div
                        key={`local-${lv.id}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border text-xs ${
                          selected
                            ? 'border-sky-500/60 bg-sky-500/10'
                            : 'kora-glass-tile'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void updateSelectedCharacterProfile({
                              mode: 'cloned_voice',
                              localVoiceBlobId: lv.id,
                              voiceBankId: lv.pcVoiceId,
                              elevenLabsVoiceId: lv.elevenLabsVoiceId || activeProfile.elevenLabsVoiceId,
                              sampleLabel: lv.name,
                              promptText: lv.promptText,
                            })
                          }
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="font-semibold text-[var(--kora-text)] truncate">
                            {lv.name} · {(lv.durationSec ?? 0).toFixed(1)}초 · 기기 보관
                          </div>
                          {lv.promptText && (
                            <div className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                              {lv.promptText}
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {pcBankReady && (
                            <button
                              type="button"
                              disabled={syncingId === lv.id}
                              onClick={() => void handleSyncLocalToPc(lv.id)}
                              className="kora-btn-glass h-8 px-2.5 rounded-xl text-[11px] font-semibold text-sky-600 dark:text-sky-300"
                            >
                              {syncingId === lv.id ? '동기화 중' : 'PC 동기화'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handlePlayBankSample(lv)}
                            className="kora-btn-glass h-8 w-8 rounded-xl inline-flex items-center justify-center"
                            title="원본 샘플 듣기"
                          >
                            {playingBankId === lv.id ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBankVoice(lv)}
                            className="kora-btn-glass h-8 w-8 rounded-xl inline-flex items-center justify-center text-rose-500"
                            title="보이스 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== TAB 2: KOREAN VOICE MODEL PACKS & ROUTING ==================== */}
        {tab === 'models' && (
          <div className="space-y-4">
            {/* Global Korean STT/TTS Routing Settings */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-sky-500" />
                  <h2 className="text-sm font-semibold text-[var(--kora-text)]">
                    전역 한국어 음성 엔진 라우팅
                  </h2>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routing.enabled}
                    onChange={(e) => void updateRoutingPatch({ enabled: e.target.checked })}
                    className="w-4 h-4 accent-sky-500"
                  />
                  <span>음성 기능 사용</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                    음성 인식 엔진
                  </span>
                  <select
                    aria-label="전역 음성 인식 엔진"
                    value={routing.sttProvider}
                    onChange={(e) =>
                      void updateRoutingPatch({ sttProvider: e.target.value as RonaVoiceSttProvider })
                    }
                    className="kora-input w-full h-9 px-3 rounded-xl text-xs"
                  >
                    {STT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                    음성 합성 엔진
                  </span>
                  <select
                    aria-label="전역 음성 합성 엔진"
                    value={routing.ttsProvider}
                    onChange={(e) =>
                      void updateRoutingPatch({ ttsProvider: e.target.value as RonaVoiceTtsProvider })
                    }
                    className="kora-input w-full h-9 px-3 rounded-xl text-xs"
                  >
                    {TTS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                    기본 Supertonic-3 한국어 화자
                  </span>
                  <select
                    aria-label="기본 한국어 화자"
                    value={routing.supertonicSpeakerId}
                    onChange={(e) =>
                      void updateRoutingPatch({ supertonicSpeakerId: Number(e.target.value) })
                    }
                    className="kora-input w-full h-9 px-3 rounded-xl text-xs"
                  >
                    {SPEAKER_OPTIONS.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold text-[var(--kora-text-secondary)]">
                    대사 읽기 범위
                  </span>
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
                    className="kora-input w-full h-9 px-3 rounded-xl text-xs"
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
                    onChange={(e) =>
                      void updateRoutingPatch({ supertonicSteps: Number(e.target.value) })
                    }
                    className="w-full h-9 accent-sky-500"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[var(--kora-text-secondary)]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routing.autoPlayAssistantReplies}
                    onChange={(e) =>
                      void updateRoutingPatch({ autoPlayAssistantReplies: e.target.checked })
                    }
                    className="w-4 h-4 accent-sky-500"
                  />
                  <span>어시스턴트 답변 자동 낭독</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routing.koreanLanguageLock}
                    onChange={(e) =>
                      void updateRoutingPatch({ koreanLanguageLock: e.target.checked })
                    }
                    className="w-4 h-4 accent-sky-500"
                  />
                  <span>한국어 우선 인식 잠금</span>
                </label>
              </div>

              {routing.ttsProvider === 'pc_external_clone' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-[var(--kora-border)]">
                  <input
                    type="text"
                    value={routing.externalCloneApiUrl}
                    onChange={(e) =>
                      void updateRoutingPatch({ externalCloneApiUrl: e.target.value })
                    }
                    placeholder="외부 복제 음성 서버 주소"
                    className="kora-input sm:col-span-2 h-9 px-3 rounded-xl text-xs"
                  />
                  <select
                    aria-label="외부 복제 서버 형식"
                    value={routing.externalCloneApiFormat}
                    onChange={(e) =>
                      void updateRoutingPatch({
                        externalCloneApiFormat: e.target.value as RonaExternalCloneApiFormat,
                      })
                    }
                    className="kora-input h-9 px-2.5 rounded-xl text-xs"
                  >
                    <option value="openai_speech">OpenAI 호환</option>
                    <option value="gpt_sovits_v2">GPT-SoVITS v2</option>
                    <option value="cosyvoice">CosyVoice</option>
                  </select>
                </div>
              )}
            </section>

            {/* PC Server Voice Model Pack */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kora-text)] flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-sky-500" />
                    <span>PC 서버 한국어 음성 모델 팩</span>
                  </h2>
                  <p className="text-[11.5px] text-[var(--kora-text-muted)] mt-0.5">
                    ZONOS3-Mini, Supertonic-3 한국어, Qwen3-ASR-0.6B, Zipformer 한국어, Silero VAD
                  </p>
                </div>
                {catalog?.pcAllowed && missingPcRecommended.length > 0 && !pcInstallStatus?.running && (
                  <button
                    type="button"
                    disabled={pcInstalling}
                    onClick={() => void handleInstallPc(missingPcRecommended)}
                    className="kora-btn-primary h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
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
                      <span className="font-mono font-semibold tabular-nums">{pcInstallStatus.percent}%</span>
                      <button
                        type="button"
                        onClick={() => void handleCancelPcInstall()}
                        className="text-rose-500 hover:underline inline-flex items-center gap-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>취소</span>
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-sky-950/15 dark:bg-white/10 overflow-hidden">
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
                    ? '외부 클라우드 API 격리 모드에서는 로컬 PC 서버 연결이 자동으로 차단됩니다.'
                    : '연결된 PC 서버가 없습니다. 설정에서 PC 서버 주소를 연결하면 PC 음성 모델을 원탭으로 설치할 수 있습니다.'}
                </div>
              ) : pcArtifacts.length === 0 ? (
                <div className="kora-glass-tile rounded-2xl px-3.5 py-3 text-xs text-[var(--kora-text-muted)]">
                  PC 서버에서 음성 모델 카탈로그를 불러오지 못했습니다. PC 서버가 실행 중인지 확인해 주세요.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {pcArtifacts.map((item) => (
                    <div
                      key={item.id}
                      className="kora-glass-tile flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--kora-text)] truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                          {item.sizeHint || formatBytes(item.sizeBytes)}
                          {item.description ? ` · ${item.description}` : ''}
                        </div>
                      </div>
                      {item.installed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0">
                          <Check className="w-3 h-3" />
                          <span>설치됨</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(pcInstallStatus?.running) || pcInstalling}
                          onClick={() => void handleInstallPc([item.id])}
                          className="kora-btn-glass h-8 px-3 rounded-xl text-[11px] font-semibold shrink-0 disabled:opacity-45"
                        >
                          설치
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Mobile On-Device Voice Model Pack */}
            <section className="kora-surface rounded-[22px] p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--kora-text)] flex items-center gap-1.5">
                  <Mic className="w-4 h-4 text-emerald-500" />
                  <span>모바일 온디바이스 한국어 음성 모델</span>
                </h2>
                <p className="text-[11.5px] text-[var(--kora-text-muted)] mt-0.5">
                  오프라인 한국어 음성 인식 4종 및 Supertonic-3 한국어 음성 합성 모델
                </p>
              </div>

              {(status?.androidDownload?.active || androidInstallingId) && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                    <span className="truncate font-medium">
                      {status?.androidDownload?.modelId || androidInstallingId} 내려받는 중
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold tabular-nums">
                        {status?.androidDownload?.percent ?? 0}%
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCancelAndroidInstall()}
                        className="text-rose-500 hover:underline inline-flex items-center gap-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>취소</span>
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-emerald-950/15 dark:bg-white/10 overflow-hidden">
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
                  온디바이스 모바일 음성 모델은 안드로이드 앱에서 원탭으로 내려받아 오프라인으로 실행할 수 있습니다.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {androidModels.map((m) => (
                    <div
                      key={m.id}
                      className="kora-glass-tile flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--kora-text)] truncate">
                          {m.name}
                        </div>
                        <div className="text-[11px] text-[var(--kora-text-muted)] truncate mt-0.5">
                          {m.sizeHint || formatBytes(m.sizeBytes)}
                          {m.description ? ` · ${m.description}` : ''}
                        </div>
                      </div>
                      {m.installed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0">
                          <Check className="w-3 h-3" />
                          <span>설치됨</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(androidInstallingId || status?.androidDownload?.active)}
                          onClick={() => void handleInstallAndroid(m.id)}
                          className="kora-btn-glass h-8 px-3 rounded-xl text-[11px] font-semibold shrink-0 disabled:opacity-45 inline-flex items-center gap-1"
                        >
                          {androidInstallingId === m.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Download className="w-3 h-3" />
                          )}
                          <span>설치</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
