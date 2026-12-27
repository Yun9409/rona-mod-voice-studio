import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit3,
  FolderOpen,
  Loader2,
  Mic,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  RonaCharacterVoiceProfile,
  RonaElevenLabsAccountVoice,
  RonaElevenLabsModelChoice,
  RonaVoiceBankEntry,
  RonaVoiceCatalogSnapshot,
  RonaVoiceCharacterItem,
  RonaVoiceRoutingConfig,
  RonaVoiceStatusSnapshot,
  RonaVoiceTtsProvider,
} from './rona-sdk';
import { conditionAudioArrayBuffer, type ConditionedReferenceAudio } from './audioConditioner';

type MainTab = 'my_voices' | 'elevenlabs';

interface ToastState {
  message: string;
  isError: boolean;
}

const SPEAKER_OPTIONS = Array.from({ length: 10 }, (_, idx) => ({
  id: idx,
  label: `기본 한국어 목소리 ${idx + 1}`,
}));

const PREVIEW_SAMPLE_STORAGE_KEY = 'rona_voice_preview_sample_v1';

const DEFAULT_PREVIEW_SAMPLE =
  '오늘은 2026년 12월 27일, 오전 2시 35분이에요. 비타민C 500mg을 하루 2번, 3.5% 할인된 1만 2천 원에 샀어요.';

const PREVIEW_SAMPLE_PRESETS: ReadonlyArray<{ id: string; label: string; text: string }> = [
  { id: 'numbers', label: '숫자·단위', text: DEFAULT_PREVIEW_SAMPLE },
  {
    id: 'dialogue',
    label: '대사 확인',
    text: '"선생님, 오늘 일정은 오후 3시 30분부터예요. 잠깐 쉬었다가 시작할까요?"',
  },
  {
    id: 'greeting',
    label: '일상 인사',
    text: '안녕하세요. 오늘 하루도 무리하지 마시고 저랑 천천히 이야기 나눠요.',
  },
];

function normalizeElevenLabsModel(raw?: string | null): RonaElevenLabsModelChoice {
  const value = (raw || '').trim();
  if (value === 'eleven_v4_turbo' || value === 'eleven_turbo_v2_5') return 'eleven_turbo_v2_5';
  if (value === 'eleven_multilingual_v2') return 'eleven_multilingual_v2';
  if (value === 'eleven_v3') return 'eleven_v3';
  return 'eleven_flash_v2_5';
}

function loadInitialPreviewSample(): string {
  try {
    const saved = window.localStorage.getItem(PREVIEW_SAMPLE_STORAGE_KEY)?.trim();
    if (saved) return saved.slice(0, 600);
  } catch {
    /* ignore */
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

export const App: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const rawBufferRef = useRef<{ buffer: ArrayBuffer; fileName: string; mimeType: string } | null>(null);
  const sampleDebounceRef = useRef<number | null>(null);
  const sampleInitializedRef = useRef(false);
  const autoFetchedElKeyRef = useRef<string>('');
  const toastTimerRef = useRef<number | null>(null);
  const cancelSynthRequestedRef = useRef(false);

  const [mainTab, setMainTab] = useState<MainTab>('my_voices');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [testTextOpen, setTestTextOpen] = useState(false);
  const [basicSpeakersOpen, setBasicSpeakersOpen] = useState(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);

  // Rename dialog state
  const [renameTarget, setRenameTarget] = useState<RonaVoiceBankEntry | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);

  const [status, setStatus] = useState<RonaVoiceStatusSnapshot | null>(null);
  const [catalog, setCatalog] = useState<RonaVoiceCatalogSnapshot | null>(null);
  const [routing, setRouting] = useState<RonaVoiceRoutingConfig>(DEFAULT_ROUTING);
  const [pcVoices, setPcVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [localVoices, setLocalVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [pcBankReady, setPcBankReady] = useState(false);
  const [characters, setCharacters] = useState<RonaVoiceCharacterItem[]>([]);
  const [selectedCharId, setSelectedCharId] = useState<string>('');

  // Staging state for upload & trim
  const [staged, setStaged] = useState<ConditionedReferenceAudio | null>(null);
  const [stagedName, setStagedName] = useState('');
  const [stagedFileName, setStagedFileName] = useState('');
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(12);
  const [conditioningBusy, setConditioningBusy] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [stagedPlaying, setStagedPlaying] = useState(false);

  // ElevenLabs state
  const [elApiKey, setElApiKey] = useState('');
  const [elVoices, setElVoices] = useState<RonaElevenLabsAccountVoice[]>([]);
  const [elVoicesLoading, setElVoicesLoading] = useState(false);
  const [elFilterTab, setElFilterTab] = useState<'custom' | 'all'>('custom');
  const [elSearchQuery, setElSearchQuery] = useState('');
  const [elPlayingVoiceId, setElPlayingVoiceId] = useState<string | null>(null);
  const [elSavingVoiceId, setElSavingVoiceId] = useState<string | null>(null);

  // Playback & model installation state
  const [sampleText, setSampleText] = useState<string>(loadInitialPreviewSample);
  const [synthesizing, setSynthesizing] = useState(false);
  const [playingOriginalId, setPlayingOriginalId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [androidZonosInstalling, setAndroidZonosInstalling] = useState(false);
  const [androidInstallingId, setAndroidInstallingId] = useState<string | null>(null);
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
      isError ? 7500 : 4000
    );
  }, []);

  const stopOriginalAudio = useCallback(() => {
    if (previewAudioRef.current) {
      try {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      } catch {}
      previewAudioRef.current = null;
    }
    setPlayingOriginalId(null);
    setElPlayingVoiceId(null);
    setStagedPlaying(false);
  }, []);

  const syncTheme = useCallback(async () => {
    try {
      const info = await window.rona?.info?.get?.();
      if (info?.theme) {
        document.documentElement.classList.toggle('dark', info.theme === 'dark');
      }
      const lp = info?.launchPayload as { characterId?: string } | undefined;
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
        if (!opts?.silent) showToast('일레븐랩스 API 키를 먼저 입력해 주세요.', true);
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
        if (!res.ok) throw new Error(res.error || '일레븐랩스 목소리 목록을 불러오지 못했습니다.');
        const list = Array.isArray(res.voices) ? res.voices : [];
        setElVoices(list);
        if (!list.some((v) => v.isCustom) && list.length > 0) setElFilterTab('all');
        if (!opts?.silent) showToast(`일레븐랩스 목소리 ${list.length}개를 불러왔습니다.`);
      } catch (err) {
        if (!opts?.silent) {
          showToast(err instanceof Error ? err.message : '목소리 목록을 불러오지 못했습니다.', true);
        }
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
        setSynthesizing(Boolean(st.ttsState?.speaking));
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
                if (!res.voices.some((v) => v.isCustom) && res.voices.length > 0) setElFilterTab('all');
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

  // Close menus on outside click
  useEffect(() => {
    if (!openMenuKey) return;
    const onDocClick = () => setOpenMenuKey(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [openMenuKey]);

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
          /* ignore */
        }
      })();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pcDownloadRunning, androidDownloadRunning]);

  useEffect(() => {
    return () => {
      if (sampleDebounceRef.current !== null) window.clearTimeout(sampleDebounceRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (staged?.blobUrl) {
        try {
          URL.revokeObjectURL(staged.blobUrl);
        } catch {}
      }
      stopOriginalAudio();
    };
  }, [staged?.blobUrl, stopOriginalAudio]);

  const updateRoutingPatch = async (patch: Partial<RonaVoiceRoutingConfig>) => {
    setRouting((prev) => ({ ...prev, ...patch }));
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
    if (sampleDebounceRef.current !== null) window.clearTimeout(sampleDebounceRef.current);
    sampleDebounceRef.current = window.setTimeout(() => {
      sampleDebounceRef.current = null;
      persistPreviewSample(nextVal);
    }, 400);
  };

  const updateSelectedCharacterProfile = async (patch: Partial<RonaCharacterVoiceProfile>) => {
    if (!selectedCharacter || !window.rona?.voice) return;
    const nextProfile: RonaCharacterVoiceProfile = { ...activeProfile, ...patch };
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
      showToast(err instanceof Error ? err.message : '캐릭터 목소리 저장에 실패했습니다.', true);
    }
  };

  const pcArtifacts = catalog?.pcArtifacts || [];
  const androidModels = catalog?.androidModels || status?.sherpaStatus?.models || [];
  const zonosArtifact = useMemo(
    () =>
      pcArtifacts.find(
        (a) => a.id.toLowerCase().includes('zonos') || a.name.toLowerCase().includes('zonos')
      ) || null,
    [pcArtifacts]
  );
  const pcZonosInstalled = Boolean(
    zonosArtifact?.installed ||
      (status?.pcAudioStatus && (status.pcAudioStatus as Record<string, unknown>).zonosReady)
  );
  const androidZonosInstalled = Boolean(status?.androidZonosInstalled || status?.androidZonosReady);
  const androidZonosDl = status?.androidZonosDownload;
  const androidZonosBusy = Boolean(androidZonosDl?.active || androidZonosInstalling);
  const pcInstallStatus = status?.pcInstallStatus || catalog?.pcInstallStatus || null;
  const isPcDesktopMode = !status?.isNativeAndroid && Boolean(pcBankReady || catalog?.pcAllowed);

  const dedupedLocalVoices = localVoices.filter(
    (lv) => !lv.pcVoiceId || !pcVoices.some((pv) => pv.id === lv.pcVoiceId)
  );
  const allBankVoices = [...pcVoices, ...dedupedLocalVoices];

  // Derive active voice display cleanly without contradictory ElevenLabs badge leakage
  const activeVoiceSummary = useMemo(() => {
    const mode = activeProfile.mode;
    if (mode === 'cloned_voice') {
      const matched = allBankVoices.find(
        (v) =>
          (v.source === 'local' && v.id === activeProfile.localVoiceBlobId) ||
          (v.source === 'pc' && v.id === activeProfile.voiceBankId)
      );
      return matched?.name || activeProfile.sampleLabel || '내 목소리';
    }
    if (mode === 'elevenlabs_direct') {
      const matched = elVoices.find((v) => v.voiceId === activeProfile.elevenLabsVoiceId);
      return matched?.name || activeProfile.sampleLabel || '일레븐랩스 목소리';
    }
    if (mode === 'preset_voice') {
      const spk = activeProfile.supertonicSpeakerId ?? routing.supertonicSpeakerId ?? 0;
      return `기본 한국어 목소리 ${spk + 1}`;
    }
    if (routing.ttsProvider === 'elevenlabs_direct') {
      return routing.elevenLabsVoiceName || '일레븐랩스 목소리';
    }
    if (routing.ttsProvider === 'ondevice_zonos3_clone' || routing.ttsProvider === 'pc_zonos3_clone') {
      return activeProfile.sampleLabel || allBankVoices[0]?.name || '내 목소리';
    }
    return `기본 한국어 목소리 ${(routing.supertonicSpeakerId ?? 0) + 1}`;
  }, [activeProfile, allBankVoices, elVoices, routing]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setConditioningBusy(true);
    try {
      const rawBuf = await file.arrayBuffer();
      rawBufferRef.current = { buffer: rawBuf, fileName: file.name, mimeType: file.type || '' };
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
      setStagedName(file.name.replace(/\.[^.]+$/, '') || '내 목소리');
      setTrimStartSec(0);
      setTrimEndSec(Math.min(15, Math.max(3, Number(conditioned.originalDurationSec.toFixed(1)))));
      showToast(`목소리 준비 완료 (${conditioned.durationSec.toFixed(1)}초)`);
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
      showToast(`구간 정리 완료 (${next.durationSec.toFixed(1)}초)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '구간 정리에 실패했습니다.', true);
    } finally {
      setConditioningBusy(false);
    }
  };

  const handleToggleStagedPlayback = () => {
    if (!staged?.blobUrl) return;
    if (stagedPlaying) {
      stopOriginalAudio();
      return;
    }
    stopOriginalAudio();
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
      const displayName = stagedName.trim() || '내 목소리';
      const res = await window.rona.voice.importVoice({
        name: displayName,
        wavBase64: staged.wavBase64,
        durationSec: staged.durationSec,
        sampleRate: staged.sampleRate,
        sourceFileName: stagedFileName || 'voice.wav',
        syncToPc: true,
      });
      if (!res.ok) throw new Error(res.error || '목소리 저장에 실패했습니다.');
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: res.pcVoiceId || undefined,
          localVoiceBlobId: res.localId || undefined,
          sampleLabel: res.entry?.name || displayName,
          autoPlayReplies: true,
        });
      }
      const preferDevice = Boolean(status?.isNativeAndroid && !(catalog?.pcAllowed && pcZonosInstalled));
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: preferDevice ? 'ondevice_zonos3_clone' : 'pc_zonos3_clone',
        autoPlayAssistantReplies: true,
      });
      setStaged(null);
      rawBufferRef.current = null;
      await refreshAll(true);
      showToast(`"${displayName}" 목소리를 저장하고 바로 적용했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '목소리 저장에 실패했습니다.', true);
    } finally {
      setRegisterBusy(false);
    }
  };

  const handleUseMyVoice = async (entry: RonaVoiceBankEntry) => {
    if (!window.rona?.voice) return;
    try {
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: entry.source === 'pc' ? entry.id : entry.pcVoiceId || undefined,
          localVoiceBlobId: entry.source === 'local' ? entry.id : undefined,
          elevenLabsVoiceId: entry.elevenLabsVoiceId || undefined,
          sampleLabel: entry.name,
          promptText: entry.promptText,
          autoPlayReplies: true,
        });
      }
      const preferDevice = Boolean(status?.isNativeAndroid && !(catalog?.pcAllowed && pcZonosInstalled));
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: preferDevice ? 'ondevice_zonos3_clone' : 'pc_zonos3_clone',
        autoPlayAssistantReplies: true,
      });
      showToast(`"${entry.name}" 목소리를 사용하도록 설정했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '목소리 변경에 실패했습니다.', true);
    }
  };

  // 원본 듣기: plays the saved .wav file directly (instant, no synthesis)
  const handlePlayOriginalSample = async (entry: RonaVoiceBankEntry) => {
    if (playingOriginalId === entry.id) {
      stopOriginalAudio();
      return;
    }
    stopOriginalAudio();
    try {
      if (entry.audioUrl) {
        const audio = new Audio(entry.audioUrl);
        previewAudioRef.current = audio;
        setPlayingOriginalId(entry.id);
        audio.onended = () => setPlayingOriginalId(null);
        audio.onerror = () => setPlayingOriginalId(null);
        await audio.play();
        return;
      }
      if (!window.rona?.voice) return;
      setPlayingOriginalId(entry.id);
      const res = await window.rona.voice.previewSpeak({
        localVoiceBlobId: entry.source === 'local' ? entry.id : undefined,
        voiceBankId: entry.source === 'pc' ? entry.id : undefined,
      });
      if (res.audioDataUrl) {
        const audio = new Audio(res.audioDataUrl);
        previewAudioRef.current = audio;
        audio.onended = () => setPlayingOriginalId(null);
        audio.onerror = () => setPlayingOriginalId(null);
        await audio.play();
      } else {
        setPlayingOriginalId(null);
        if (res.error) showToast(res.error, true);
      }
    } catch (err) {
      setPlayingOriginalId(null);
      showToast(err instanceof Error ? err.message : '원본 음성을 재생하지 못했습니다.', true);
    }
  };

  // 문장 읽어보기: synthesizes test sentence with active voice (shows "목소리 만드는 중..." + 취소)
  const handleSpeakSentence = async () => {
    if (!window.rona?.voice) return;
    if (synthesizing) {
      cancelSynthRequestedRef.current = true;
      await window.rona.voice.stopSpeak().catch(() => undefined);
      setSynthesizing(false);
      return;
    }
    stopOriginalAudio();
    persistPreviewSample(sampleText);
    cancelSynthRequestedRef.current = false;
    setSynthesizing(true);
    try {
      const res = await window.rona.voice.previewSpeak({
        text: sampleText.trim() || DEFAULT_PREVIEW_SAMPLE,
        characterId: selectedCharacter?.id,
        voiceProfile: selectedCharacter ? activeProfile : undefined,
        itemId: `voice-studio-preview-${selectedCharacter?.id || 'global'}`,
      });
      if (!cancelSynthRequestedRef.current && !res.ok && res.error) {
        showToast(res.error, true);
      }
    } catch (err) {
      if (!cancelSynthRequestedRef.current) {
        showToast(err instanceof Error ? err.message : '문장 읽어보기에 실패했습니다.', true);
      }
    } finally {
      cancelSynthRequestedRef.current = false;
      setSynthesizing(false);
    }
  };

  const handleExportVoice = async (entry: RonaVoiceBankEntry) => {
    setOpenMenuKey(null);
    if (isPcDesktopMode && window.rona?.voice?.openVoicesFolder) {
      try {
        const res = await window.rona.voice.openVoicesFolder();
        if (!res.ok) throw new Error(res.error || '폴더를 열지 못했습니다.');
        showToast('목소리 저장 폴더를 열었습니다.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : '폴더 열기에 실패했습니다.', true);
      }
      return;
    }
    if (!window.rona?.voice?.exportVoiceToDownloads) return;
    setExportingId(entry.id);
    try {
      const res = await window.rona.voice.exportVoiceToDownloads({
        voiceId: entry.id,
        source: entry.source,
      });
      if (!res.ok) throw new Error(res.error || '파일 저장에 실패했습니다.');
      showToast(`"${entry.name}" 파일을 다운로드 폴더에 저장했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '파일 저장에 실패했습니다.', true);
    } finally {
      setExportingId(null);
    }
  };

  const handleSendToPc = async (entry: RonaVoiceBankEntry) => {
    setOpenMenuKey(null);
    if (!window.rona?.voice) return;
    setSyncingId(entry.id);
    try {
      const res = await window.rona.voice.importVoice({ localVoiceId: entry.id, syncToPc: true });
      if (!res.ok) throw new Error(res.error || 'PC 보내기에 실패했습니다.');
      if (selectedCharacter && activeProfile.localVoiceBlobId === entry.id && res.pcVoiceId) {
        await updateSelectedCharacterProfile({ mode: 'cloned_voice', voiceBankId: res.pcVoiceId });
      }
      await refreshAll(true);
      showToast(`"${entry.name}" 목소리를 PC로 보냈습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PC 보내기에 실패했습니다.', true);
    } finally {
      setSyncingId(null);
    }
  };

  const handleOpenRename = (entry: RonaVoiceBankEntry) => {
    setOpenMenuKey(null);
    setRenameTarget(entry);
    setRenameDraft(entry.name);
  };

  const handleConfirmRename = async () => {
    if (!renameTarget || !renameDraft.trim()) return;
    if (!window.rona?.voice?.renameVoice) {
      showToast('현재 앱 버전에서 이름 변경을 지원하지 않습니다.', true);
      setRenameTarget(null);
      return;
    }
    setRenameBusy(true);
    try {
      const res = await window.rona.voice.renameVoice({
        voiceId: renameTarget.id,
        name: renameDraft.trim(),
      });
      if (!res.ok) throw new Error(res.error || '이름 변경에 실패했습니다.');
      setRenameTarget(null);
      await refreshAll(true);
      showToast('목소리 이름을 변경했습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '이름 변경에 실패했습니다.', true);
    } finally {
      setRenameBusy(false);
    }
  };

  const handleDeleteVoice = async (entry: RonaVoiceBankEntry) => {
    setOpenMenuKey(null);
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
      showToast(`"${entry.name}" 목소리를 삭제했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '삭제에 실패했습니다.', true);
    }
  };

  const handleSaveElevenLabsToMyVoices = async (voice: RonaElevenLabsAccountVoice) => {
    if (!window.rona?.voice) return;
    const apiKey = elApiKey.trim() || routing.elevenLabsApiKey;
    if (!apiKey) {
      showToast('일레븐랩스 API 키를 먼저 입력해 주세요.', true);
      return;
    }
    setElSavingVoiceId(voice.voiceId);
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
      if (!res.ok) throw new Error(res.error || '내 목소리로 저장하지 못했습니다.');
      await refreshAll(true);
      showToast(`"${voice.name}"을(를) 내 목소리 보관함에 저장했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '저장에 실패했습니다.', true);
    } finally {
      setElSavingVoiceId(null);
    }
  };

  const handleUseElevenLabsNow = async (voice: RonaElevenLabsAccountVoice) => {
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
      showToast(`"${voice.name}" 목소리를 바로 사용하도록 설정했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '목소리 적용에 실패했습니다.', true);
    }
  };

  const handlePreviewElevenLabs = async (voice: RonaElevenLabsAccountVoice) => {
    if (elPlayingVoiceId === voice.voiceId) {
      stopOriginalAudio();
      return;
    }
    stopOriginalAudio();
    if (!voice.previewUrl) {
      showToast('이 목소리는 기본 미리듣기 음원이 없습니다. 바로 쓰기 후 문장 읽어보기를 사용해 주세요.', true);
      return;
    }
    try {
      const audio = new Audio(voice.previewUrl);
      previewAudioRef.current = audio;
      setElPlayingVoiceId(voice.voiceId);
      audio.onended = () => setElPlayingVoiceId(null);
      audio.onerror = () => setElPlayingVoiceId(null);
      await audio.play();
    } catch {
      setElPlayingVoiceId(null);
    }
  };

  const handleUseBasicSpeaker = async (speakerId: number) => {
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
          sampleLabel: `기본 한국어 목소리 ${speakerId + 1}`,
          autoPlayReplies: true,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: provider,
        supertonicSpeakerId: speakerId,
        autoPlayAssistantReplies: true,
      });
      showToast(`기본 한국어 목소리 ${speakerId + 1}로 변경했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '목소리 변경에 실패했습니다.', true);
    }
  };

  const handleInstallAndroidZonos = async () => {
    if (!window.rona?.voice) return;
    setAndroidZonosInstalling(true);
    try {
      const res = await window.rona.voice.installModel({ target: 'android', modelId: 'zonos3-mini' });
      if (!res.ok && res.error) showToast(res.error, true);
      else showToast('온디바이스 목소리 모델 설치를 완료했습니다.');
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '모델 설치에 실패했습니다.', true);
    } finally {
      setAndroidZonosInstalling(false);
    }
  };

  const handleCancelAndroidInstall = async () => {
    if (!window.rona?.voice) return;
    await window.rona.voice.cancelInstall({ target: 'android' }).catch(() => undefined);
    setAndroidZonosInstalling(false);
    setAndroidInstallingId(null);
    await refreshAll(true);
    showToast('모델 다운로드를 취소했습니다.');
  };

  const handleInstallPcZonos = async () => {
    if (!window.rona?.voice || !zonosArtifact) return;
    setPcInstalling(true);
    try {
      const res = await window.rona.voice.installModel({ target: 'pc', ids: [zonosArtifact.id] });
      if (!res.ok && res.error) {
        showToast(res.error, true);
        setPcInstalling(false);
      } else {
        showToast('PC 목소리 모델 설치를 시작했습니다.');
      }
      await refreshAll(true);
    } catch (err) {
      setPcInstalling(false);
      showToast(err instanceof Error ? err.message : 'PC 모델 설치에 실패했습니다.', true);
    }
  };

  const handleInstallAndroidBasic = async (modelId: string) => {
    if (!window.rona?.voice) return;
    setAndroidInstallingId(modelId);
    try {
      const res = await window.rona.voice.installModel({ target: 'android', modelId });
      if (!res.ok && res.error) showToast(res.error, true);
      else showToast('기본 한국어 목소리 모델을 설치했습니다.');
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '모델 설치에 실패했습니다.', true);
    } finally {
      setAndroidInstallingId(null);
    }
  };

  const filteredElVoices = useMemo(() => {
    const q = elSearchQuery.trim().toLowerCase();
    return elVoices.filter((v) => {
      if (elFilterTab === 'custom' && !v.isCustom) return false;
      if (!q) return true;
      return v.name.toLowerCase().includes(q) || (v.description || '').toLowerCase().includes(q);
    });
  }, [elVoices, elFilterTab, elSearchQuery]);

  const needsFreeModelInstall = Boolean(
    (status?.isNativeAndroid && !androidZonosInstalled) ||
      (!status?.isNativeAndroid && catalog?.pcAllowed && !pcZonosInstalled && zonosArtifact)
  );

  const activeSpeakerId = activeProfile.supertonicSpeakerId ?? routing.supertonicSpeakerId ?? 0;

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden px-4 pt-3 pb-24">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Compact Header */}
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Mic className="w-4 h-4 text-[var(--kora-accent-text)] shrink-0" />
            <h1 className="text-[17px] font-bold text-[var(--kora-text)] truncate">보이스 스튜디오</h1>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {characters.length > 0 && (
              <select
                value={selectedCharacter?.id || ''}
                onChange={(e) => setSelectedCharId(e.target.value)}
                aria-label="적용 캐릭터 선택"
                className="kora-input h-8 px-2.5 rounded-lg text-xs font-medium max-w-[130px]"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll()}
              aria-label="새로고침"
              className="h-8 w-8 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-1)] flex items-center justify-center text-[var(--kora-text-secondary)]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Top Slim Active Voice Bar + Collapsible Test Sentence */}
        <section
          aria-label="현재 사용 중인 목소리"
          className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)] divide-y divide-[var(--kora-border)] overflow-hidden"
        >
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-[var(--kora-text-muted)]">사용 중</p>
              <p className="text-[13.5px] font-bold text-[var(--kora-text)] truncate">
                {activeVoiceSummary}
              </p>
            </div>

            {synthesizing ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-medium text-[var(--kora-accent-text)] inline-flex items-center gap-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>목소리 만드는 중...</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleSpeakSentence()}
                  className="h-8 px-2.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>취소</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSpeakSentence()}
                className="h-9 px-3 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>문장 읽어보기</span>
              </button>
            )}
          </div>

          {/* Collapsible Test Sentence */}
          <div>
            <button
              type="button"
              onClick={() => setTestTextOpen((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs text-[var(--kora-text-muted)] hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
            >
              <span className="truncate">
                테스트 문장: <span className="text-[var(--kora-text-secondary)]">{sampleText}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${testTextOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {testTextOpen && (
              <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-[var(--kora-border)]">
                <div className="flex flex-wrap gap-1.5">
                  {PREVIEW_SAMPLE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSampleText(p.text);
                        persistPreviewSample(p.text);
                      }}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium border ${
                        sampleText.trim() === p.text
                          ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                          : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-[var(--kora-text-secondary)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={sampleText}
                  onChange={(e) => handleSampleTextChange(e.target.value)}
                  onBlur={() => persistPreviewSample(sampleText)}
                  placeholder="읽어볼 한국어 테스트 문장을 입력해 주세요"
                  className="kora-input w-full px-3 py-2 rounded-lg text-xs leading-relaxed resize-none"
                />
              </div>
            )}
          </div>
        </section>

        {/* 2-Tab Segmented Switch: 내 목소리 | 일레븐랩스 */}
        <div
          role="tablist"
          aria-label="보이스 스튜디오 탭"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'my_voices'}
            onClick={() => setMainTab('my_voices')}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              mainTab === 'my_voices'
                ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-2)]'
            }`}
          >
            내 목소리 · {allBankVoices.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'elevenlabs'}
            onClick={() => setMainTab('elevenlabs')}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              mainTab === 'elevenlabs'
                ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-2)]'
            }`}
          >
            일레븐랩스
          </button>
        </div>

        {/* ==================== TAB 1: 내 목소리 ==================== */}
        {mainTab === 'my_voices' && (
          <div className="space-y-4">
            {/* Slim Install Strip (Only visible when free voice model is NOT installed yet) */}
            {needsFreeModelInstall && (
              <section className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[var(--kora-text)]">
                      내 목소리 만들기 · 기기에서 바로 사용
                    </p>
                    <p className="text-[11px] text-[var(--kora-text-muted)] mt-0.5">
                      온디바이스 목소리 모델(약 1.1 GB)을 한 번 내려받으면 기기에서 바로 읽어줍니다.
                    </p>
                  </div>
                  {status?.isNativeAndroid ? (
                    androidZonosBusy ? (
                      <button
                        type="button"
                        onClick={() => void handleCancelAndroidInstall()}
                        className="h-8 px-2.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-semibold shrink-0"
                      >
                        취소
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleInstallAndroidZonos()}
                        className="h-8 px-3 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>모델 받기</span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(pcInstallStatus?.running) || pcInstalling}
                      onClick={() => void handleInstallPcZonos()}
                      className="h-8 px-3 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PC에 받기</span>
                    </button>
                  )}
                </div>

                {androidZonosBusy && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--kora-text-muted)]">
                      <span className="truncate">{androidZonosDl?.phase || '모델 내려받는 중...'}</span>
                      <span className="tabular-nums shrink-0">{Math.round(androidZonosDl?.percent ?? 0)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--kora-surface-2)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--kora-accent)] transition-all duration-300"
                        style={{ width: `${Math.max(4, Math.min(100, Math.round(androidZonosDl?.percent ?? 4)))}%` }}
                      />
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Voice Library Header + Add Button */}
            <section className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="text-xs font-semibold text-[var(--kora-text-muted)]">
                  목소리 보관함 · {allBankVoices.length}개
                </h2>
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
                  className="h-8 px-2.5 rounded-lg bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-xs font-semibold inline-flex items-center gap-1"
                >
                  {conditioningBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>목소리 추가</span>
                </button>
              </div>

              {/* Staged Upload Trimmer */}
              {staged && (
                <div className="rounded-xl border border-[var(--kora-accent)]/45 bg-[var(--kora-surface-1)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--kora-text)] truncate">{stagedFileName}</span>
                    <span className="text-[11px] text-[var(--kora-text-muted)] tabular-nums shrink-0">
                      {staged.durationSec.toFixed(1)}초
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--kora-text-muted)] tabular-nums">
                        시작 · {trimStartSec.toFixed(1)}초
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0.5, Number((staged.originalDurationSec - 1).toFixed(1)))}
                        step={0.1}
                        value={trimStartSec}
                        onChange={(e) => {
                          const s = Number(e.target.value);
                          setTrimStartSec(s);
                          if (trimEndSec < s + 1) setTrimEndSec(Math.min(staged.originalDurationSec, s + 3));
                        }}
                        className="w-full"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--kora-text-muted)] tabular-nums">
                        끝 · {trimEndSec.toFixed(1)}초 (권장 3~15초)
                      </span>
                      <input
                        type="range"
                        min={Math.min(staged.originalDurationSec, trimStartSec + 1)}
                        max={Math.min(staged.originalDurationSec, trimStartSec + 15)}
                        step={0.1}
                        value={trimEndSec}
                        onChange={(e) => setTrimEndSec(Number(e.target.value))}
                        className="w-full"
                      />
                    </label>
                  </div>

                  <input
                    type="text"
                    value={stagedName}
                    onChange={(e) => setStagedName(e.target.value)}
                    placeholder="목소리 이름"
                    className="kora-input w-full h-9 px-3 rounded-lg text-xs"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleStagedPlayback}
                      className="h-8 px-2.5 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-xs font-medium inline-flex items-center gap-1"
                    >
                      {stagedPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3" />}
                      <span>{stagedPlaying ? '정지' : '원본 듣기'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={conditioningBusy}
                      onClick={() => void handleReconditionTrim()}
                      className="h-8 px-2.5 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Scissors className="w-3 h-3" />
                      <span>구간 적용</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopOriginalAudio();
                        setStaged(null);
                      }}
                      className="h-8 px-2.5 rounded-lg text-xs text-[var(--kora-text-muted)]"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={registerBusy}
                      onClick={() => void handleRegisterStagedVoice()}
                      className="h-8 px-3 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold inline-flex items-center gap-1 ml-auto"
                    >
                      {registerBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>저장하고 쓰기</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Flat Hairline-Divided Voice List */}
              <div className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)] divide-y divide-[var(--kora-border)]">
                {allBankVoices.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    <p className="text-xs text-[var(--kora-text-muted)]">
                      저장된 목소리가 없습니다. 음성 파일을 올리거나 일레븐랩스 탭에서 샘플 저장을 사용해 보세요.
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>음성 파일 올리기</span>
                    </button>
                  </div>
                ) : (
                  allBankVoices.map((entry) => {
                    const key = `${entry.source}:${entry.id}`;
                    const isUsed =
                      (activeProfile.mode === 'cloned_voice' ||
                        routing.ttsProvider === 'ondevice_zonos3_clone' ||
                        routing.ttsProvider === 'pc_zonos3_clone') &&
                      ((entry.source === 'pc' && activeProfile.voiceBankId === entry.id) ||
                        (entry.source === 'local' && activeProfile.localVoiceBlobId === entry.id));
                    const isOriginalPlaying = playingOriginalId === entry.id;
                    const menuOpen = openMenuKey === key;

                    return (
                      <div key={key} className="p-3.5 space-y-2.5 relative">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13.5px] font-semibold text-[var(--kora-text)] truncate">
                              {entry.name}
                            </span>
                            <span className="text-[11px] text-[var(--kora-text-muted)] tabular-nums shrink-0">
                              {(entry.durationSec ?? 0).toFixed(1)}초
                            </span>
                          </div>
                          {isUsed && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[10.5px] font-semibold shrink-0">
                              사용 중
                            </span>
                          )}
                        </div>

                        {/* Single-Row 3 Slim Buttons: [이 목소리 쓰기] / [원본 듣기] / [⋯] */}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleUseMyVoice(entry)}
                            className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                              isUsed
                                ? 'border border-[var(--kora-accent)]/45 bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                                : 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isUsed ? '사용 중' : '이 목소리 쓰기'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handlePlayOriginalSample(entry)}
                            className="h-8 px-2.5 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-xs font-medium text-[var(--kora-text)] inline-flex items-center gap-1"
                          >
                            {isOriginalPlaying ? (
                              <Square className="w-3 h-3 fill-current text-rose-500" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                            <span>{isOriginalPlaying ? '정지' : '원본 듣기'}</span>
                          </button>

                          <div className="relative ml-auto">
                            <button
                              type="button"
                              aria-label={`${entry.name} 더보기`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuKey(menuOpen ? null : key);
                              }}
                              className="h-8 w-8 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-[var(--kora-text-secondary)] flex items-center justify-center"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {menuOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-0 top-9 z-30 w-40 rounded-xl border border-[var(--kora-border-strong)] bg-[var(--kora-surface-modal)] p-1 shadow-xl space-y-0.5"
                              >
                                <button
                                  type="button"
                                  disabled={exportingId === entry.id}
                                  onClick={() => void handleExportVoice(entry)}
                                  className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-[var(--kora-text)] hover:bg-[var(--kora-surface-2)] flex items-center gap-2"
                                >
                                  {isPcDesktopMode ? (
                                    <FolderOpen className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                  )}
                                  <span>{isPcDesktopMode ? '폴더 열기' : '파일 저장'}</span>
                                </button>

                                {entry.source === 'local' && pcBankReady && (
                                  <button
                                    type="button"
                                    disabled={syncingId === entry.id}
                                    onClick={() => void handleSendToPc(entry)}
                                    className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-[var(--kora-text)] hover:bg-[var(--kora-surface-2)] flex items-center gap-2"
                                  >
                                    <Send className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                    <span>{syncingId === entry.id ? '보내는 중...' : 'PC 보내기'}</span>
                                  </button>
                                )}

                                {entry.source === 'local' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenRename(entry)}
                                    className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-[var(--kora-text)] hover:bg-[var(--kora-surface-2)] flex items-center gap-2"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                    <span>이름 변경</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => void handleDeleteVoice(entry)}
                                  className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-rose-500 hover:bg-rose-500/10 flex items-center gap-2"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>삭제</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Collapsible Basic Korean Speakers (10 built-in voices) */}
            <section className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)] overflow-hidden">
              <button
                type="button"
                onClick={() => setBasicSpeakersOpen((v) => !v)}
                className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left"
              >
                <div>
                  <p className="text-[13px] font-semibold text-[var(--kora-text)]">기본 한국어 목소리</p>
                  <p className="text-[11px] text-[var(--kora-text-muted)]">
                    별도 파일 없이 바로 쓰는 기본 한국어 목소리 10종
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--kora-text-muted)] transition-transform ${
                    basicSpeakersOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {basicSpeakersOpen && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--kora-border)] space-y-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {SPEAKER_OPTIONS.map((sp) => {
                      const active =
                        (activeProfile.mode === 'preset_voice' ||
                          routing.ttsProvider === 'ondevice_supertonic3_ko' ||
                          routing.ttsProvider === 'pc_supertonic3_ko') &&
                        activeSpeakerId === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => void handleUseBasicSpeaker(sp.id)}
                          className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-1 ${
                            active
                              ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] font-semibold'
                              : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-[var(--kora-text)]'
                          }`}
                        >
                          <span className="truncate">{sp.label}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {status?.isNativeAndroid && androidModels.length > 0 && (
                    <div className="pt-2 border-t border-[var(--kora-border)] divide-y divide-[var(--kora-border)]">
                      {androidModels.map((m) => {
                        const busy = androidInstallingId === m.id;
                        return (
                          <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[var(--kora-text)] truncate">{m.name}</p>
                              <p className="text-[11px] text-[var(--kora-text-muted)]">
                                {m.installed ? '설치됨' : m.sizeHint}
                              </p>
                            </div>
                            {!m.installed && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleInstallAndroidBasic(m.id)}
                                className="h-8 px-2.5 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-xs font-medium shrink-0"
                              >
                                {busy ? '받는 중...' : '받기'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== TAB 2: 일레븐랩스 ==================== */}
        {mainTab === 'elevenlabs' && (
          <div className="space-y-3.5">
            {/* API Key & Search Bar */}
            <section className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)] p-3.5 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={elApiKey}
                  onChange={(e) => setElApiKey(e.target.value)}
                  placeholder="일레븐랩스 API 키 입력"
                  className="kora-input flex-1 min-w-0 h-9 px-3 rounded-lg text-xs"
                />
                <button
                  type="button"
                  disabled={elVoicesLoading}
                  onClick={() => void loadElevenLabsVoices({ forceRefresh: true })}
                  className="h-9 px-3 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  {elVoicesLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>불러오기</span>
                </button>
              </div>

              {elVoices.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-[var(--kora-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={elSearchQuery}
                      onChange={(e) => setElSearchQuery(e.target.value)}
                      placeholder="목소리 검색"
                      className="kora-input w-full h-8 pl-8 pr-2.5 rounded-lg text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setElFilterTab('custom')}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium ${
                        elFilterTab === 'custom'
                          ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] font-semibold'
                          : 'bg-[var(--kora-surface-2)] text-[var(--kora-text-secondary)]'
                      }`}
                    >
                      내 보유
                    </button>
                    <button
                      type="button"
                      onClick={() => setElFilterTab('all')}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium ${
                        elFilterTab === 'all'
                          ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] font-semibold'
                          : 'bg-[var(--kora-surface-2)] text-[var(--kora-text-secondary)]'
                      }`}
                    >
                      전체
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Hairline-Divided ElevenLabs Voice List */}
            <section className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-1)] divide-y divide-[var(--kora-border)] overflow-hidden">
              {filteredElVoices.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--kora-text-muted)]">
                  {elVoicesLoading
                    ? '목소리 목록을 불러오는 중...'
                    : '위에서 API 키를 입력하고 불러오기를 눌러 주세요.'}
                </div>
              ) : (
                filteredElVoices.slice(0, 60).map((voice) => {
                  const isUsed =
                    activeProfile.mode === 'elevenlabs_direct' &&
                    activeProfile.elevenLabsVoiceId === voice.voiceId;
                  const saving = elSavingVoiceId === voice.voiceId;
                  const playing = elPlayingVoiceId === voice.voiceId;

                  return (
                    <div key={voice.voiceId} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13.5px] font-semibold text-[var(--kora-text)] truncate">
                              {voice.name}
                            </span>
                            {isUsed && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[10.5px] font-semibold shrink-0">
                                사용 중
                              </span>
                            )}
                          </div>
                        </div>
                        {voice.previewUrl && (
                          <button
                            type="button"
                            onClick={() => void handlePreviewElevenLabs(voice)}
                            aria-label={`${voice.name} 미리듣기`}
                            className="h-8 w-8 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] flex items-center justify-center text-[var(--kora-text-secondary)] shrink-0"
                          >
                            {playing ? (
                              <Square className="w-3 h-3 fill-current text-rose-500" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* 2 Slim Buttons: [내 목소리로 저장] / [바로 쓰기] */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveElevenLabsToMyVoices(voice)}
                          className="h-8 px-2.5 rounded-lg border border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-xs font-medium text-[var(--kora-text)] inline-flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          {saving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span className="truncate">{saving ? '저장 중...' : '내 목소리로 저장'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUseElevenLabsNow(voice)}
                          className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 ${
                            isUsed
                              ? 'border border-[var(--kora-accent)]/45 bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                              : 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span className="truncate">{isUsed ? '사용 중' : '바로 쓰기'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </div>
        )}
      </div>

      {/* Rename Voice Dialog */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setRenameTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="목소리 이름 변경"
            className="w-full max-w-sm rounded-2xl border border-[var(--kora-border-strong)] bg-[var(--kora-surface-modal)] p-4 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-[var(--kora-text)]">이름 변경</h3>
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleConfirmRename();
              }}
              className="kora-input w-full h-9 px-3 rounded-lg text-xs"
              autoFocus
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="h-8 px-3 rounded-lg border border-[var(--kora-border)] text-xs font-medium text-[var(--kora-text-secondary)]"
              >
                취소
              </button>
              <button
                type="button"
                disabled={renameBusy || !renameDraft.trim()}
                onClick={() => void handleConfirmRename()}
                className="h-8 px-3 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-xs font-semibold disabled:opacity-45"
              >
                {renameBusy ? '저장 중...' : '저장'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,28rem)]">
          <div
            className={`rounded-xl border px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2.5 text-xs font-medium ${
              toast.isError
                ? 'border-rose-400/70 bg-rose-600 text-white'
                : 'border-emerald-400/45 bg-zinc-900/95 text-white'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {toast.isError ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              )}
              <span className="break-words">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="h-7 px-2 rounded-md bg-white/15 text-white text-[11px] font-semibold shrink-0"
            >
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
