import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  Loader2,
  Mic,
  Monitor,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Send,
  SlidersHorizontal,
  Smartphone,
  Square,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { AnchoredPortalPopover } from './AnchoredPortalPopover';
import type {
  RonaCharacterVoiceProfile,
  RonaElevenLabsAccountVoice,
  RonaElevenLabsModelChoice,
  RonaElevenLabsModelInfo,
  RonaSpeechQuoteFilterChoice,
  RonaVoiceBankEntry,
  RonaVoiceCatalogSnapshot,
  RonaVoiceCharacterItem,
  RonaVoiceRoutingConfig,
  RonaVoiceStatusSnapshot,
  RonaVoiceTtsProvider,
} from './rona-sdk';
import { conditionAudioArrayBuffer, type ConditionedReferenceAudio } from './audioConditioner';

type MainTab = 'my_voices' | 'voice_create' | 'external';
type VoiceCreateMode = 'design' | 'custom';
type VoiceExecutionTarget = 'phone' | 'pc';

interface Qwen3CustomSpeakerMeta {
  id:
    | 'Sohee'
    | 'Serena'
    | 'Vivian'
    | 'Ryan'
    | 'Aiden'
    | 'Ono_Anna'
    | 'Dylan'
    | 'Eric'
    | 'Uncle_Fu';
  subtitle: string;
}

const QWEN3_CUSTOM_SPEAKERS: ReadonlyArray<Qwen3CustomSpeakerMeta> = [
  { id: 'Sohee', subtitle: '한국어 여성' },
  { id: 'Serena', subtitle: '차분한 여성' },
  { id: 'Vivian', subtitle: '밝은 여성' },
  { id: 'Ryan', subtitle: '명료한 남성' },
  { id: 'Aiden', subtitle: '경쾌한 남성' },
  { id: 'Ono_Anna', subtitle: '섬세한 여성' },
  { id: 'Dylan', subtitle: '담백한 남성' },
  { id: 'Eric', subtitle: '활기찬 남성' },
  { id: 'Uncle_Fu', subtitle: '깊은 저음 남성' },
];

const DEFAULT_VOICE_DESIGN_DESCRIPTION = '차분하고 따뜻한 20대 한국어 여성, 또렷한 발음과 부드러운 억양';
const DEFAULT_VOICE_DESIGN_SAMPLE_TEXT = '안녕하세요, 오늘 하루도 편안하게 시작해 볼까요? 천천히 이야기 나눠요.';
const DEFAULT_CUSTOM_VOICE_PREVIEW_TEXT = '반가워요! 오늘 일정은 제가 차근차근 안내해 드릴게요.';

const EXECUTION_TARGET_STORAGE_KEY = 'rona_voice_execution_target_v1';
const THEME_STORAGE_KEY = 'rona_voice_studio_theme_v1';
const PALETTE_STORAGE_KEY = 'rona_voice_studio_palette_v1';

function readStoredExecutionTarget(): VoiceExecutionTarget | null {
  try {
    const saved = window.localStorage.getItem(EXECUTION_TARGET_STORAGE_KEY);
    if (saved === 'pc' || saved === 'phone') return saved;
  } catch {
    /* ignore */
  }
  return null;
}

function loadInitialExecutionTarget(): VoiceExecutionTarget {
  return readStoredExecutionTarget() ?? 'phone';
}

function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
}

type ExtendedImportVoicePayload = Parameters<typeof window.rona.voice.importVoice>[0] & {
  alreadyConditioned?: boolean;
};

type ExtendedDesignVoicePayload = Parameters<NonNullable<typeof window.rona.voice.designVoice>>[0] & {
  pitch?: number;
  preferDevice?: boolean;
  provider?: string;
  modelId?: string;
};

type ExtendedCustomVoicePayload = Parameters<
  NonNullable<typeof window.rona.voice.synthesizeCustomVoice>
>[0] & {
  pitch?: number;
  preferDevice?: boolean;
};

type ExtendedPreviewSpeakPayload = Parameters<typeof window.rona.voice.previewSpeak>[0] & {
  pitch?: number;
  preferDevice?: boolean;
};

interface ToastState {
  message: string;
  isError: boolean;
}

interface PcAudioModelInfo {
  id: string;
  name: string;
  category?: string;
  hiddenInUi?: boolean;
  uiScope?: 'main' | 'voice_create' | 'runtime';
  installed: boolean;
  active?: boolean;
  status?: 'running' | 'ready' | 'not_installed';
  sizeHint?: string;
  sizeBytes?: number;
  path?: string;
}

const PREVIEW_SAMPLE_STORAGE_KEY = 'rona_voice_preview_sample_v1';

const DEFAULT_PREVIEW_SAMPLE =
  '오늘은 2026년 12월 27일, 오전 2시 35분이에요. 비타민C 500mg을 하루 2번, 3.5% 할인된 1만 2천 원에 샀어요.';

const ELEVENLABS_STATIC_MODELS: ReadonlyArray<RonaElevenLabsModelInfo> = [
  {
    id: 'eleven_v4',
    name: 'Eleven v4',
    label: 'Eleven v4 · 최고 감정 · 90+ 언어',
    supportsAudioTags: true,
    voiceSettingsMode: 'v4',
  },
  {
    id: 'eleven_v4_turbo',
    name: 'Eleven v4 Turbo',
    label: 'Eleven v4 Turbo · 실시간 ~100ms · 표현력',
    supportsAudioTags: true,
    voiceSettingsMode: 'v4',
  },
  {
    id: 'eleven_v3',
    name: 'Eleven v3',
    label: 'Eleven v3 · 표현력 · 오디오 태그',
    supportsAudioTags: true,
    voiceSettingsMode: 'v3',
  },
  {
    id: 'eleven_v3_conversational',
    name: 'Eleven v3 Conversational',
    label: 'Eleven v3 Conversational · 대화 특화',
    supportsAudioTags: true,
    voiceSettingsMode: 'v3',
  },
  {
    id: 'eleven_flash_v2_5',
    name: 'Eleven Flash v2.5',
    label: 'Eleven Flash v2.5 · 초고속 · 32 언어',
    supportsAudioTags: false,
    voiceSettingsMode: 'v2',
  },
  {
    id: 'eleven_multilingual_v2',
    name: 'Eleven Multilingual v2',
    label: 'Eleven Multilingual v2 · 장문 안정',
    supportsAudioTags: false,
    voiceSettingsMode: 'v2',
  },
];

const KNOWN_EL_MODELS = new Set<string>([
  ...ELEVENLABS_STATIC_MODELS.map((m) => m.id),
  'eleven_turbo_v2_5',
]);

function getElModelCaps(raw?: string | null) {
  const m = String(normalizeElevenLabsModel(raw)).toLowerCase();
  if (m.startsWith('eleven_v4')) {
    return {
      mode: 'v4' as const,
      supportsAudioTags: true,
      supportsStability: true,
      supportsSimilarity: true,
      supportsStyle: false,
      supportsSpeed: false,
    };
  }
  if (m.startsWith('eleven_v3')) {
    return {
      mode: 'v3' as const,
      supportsAudioTags: true,
      supportsStability: true,
      supportsSimilarity: false,
      supportsStyle: false,
      supportsSpeed: false,
    };
  }
  return {
    mode: 'v2' as const,
    supportsAudioTags: false,
    supportsStability: true,
    supportsSimilarity: true,
    supportsStyle: true,
    supportsSpeed: true,
  };
}

type ReadingScopeValue = 'normal' | 'double' | 'single' | 'both' | 'all_narration';

const READING_SCOPE_OPTIONS: ReadonlyArray<{ value: ReadingScopeValue; label: string }> = [
  { value: 'normal', label: '지문 제외 일반 읽기' },
  { value: 'double', label: '큰따옴표 대사만 읽기' },
  { value: 'single', label: '작은따옴표만 읽기' },
  { value: 'both', label: '큰·작은따옴표만 읽기' },
  { value: 'all_narration', label: '행동 지문 포함 전체 읽기' },
];

const WAVEFORM_BASE_BARS = [
  24, 42, 32, 60, 78, 48, 86, 64, 38, 72, 92, 54, 44, 80, 68, 36,
  58, 88, 74, 46, 84, 62, 40, 76, 94, 52, 66, 44, 70, 50, 34, 26,
];

function normalizeElevenLabsModel(raw?: string | null): RonaElevenLabsModelChoice {
  const value = (raw || '').trim();
  if (!value) return 'eleven_flash_v2_5';
  if (KNOWN_EL_MODELS.has(value)) return value;
  if (/^eleven_[a-z0-9_.-]{2,64}$/i.test(value)) return value;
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

function formatBytesHuman(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatElapsedTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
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

interface VoiceModelGuideMeta {
  roleTag: string;
  recommendedBadge?: string;
  summary: string;
}

function describeVoiceModelGuide(model: {
  id?: string;
  name?: string;
  category?: string;
  kind?: string;
  recommended?: boolean;
}): VoiceModelGuideMeta {
  const key = `${model.id || ''} ${model.name || ''}`.toLowerCase();
  if (key.includes('voxcpm2')) {
    return {
      roleTag: '48kHz 자연 음성 · 복제 · 디자인',
      recommendedBadge: '추천',
      summary: '48kHz 고음질 한국어 보이스 클로닝과 글 묘사 기반 보이스 디자인을 함께 지원합니다.',
    };
  }
  if (key.includes('qwen3-1.7b-voicedesign') || key.includes('보이스 디자인')) {
    return {
      roleTag: '보이스 디자인',
      summary: '원하는 목소리 특징을 글로 묘사해 새 캐릭터 샘플을 직접 생성합니다.',
    };
  }
  if (key.includes('qwen3-1.7b-customvoice') || key.includes('커스텀 보이스')) {
    return {
      roleTag: '커스텀 보이스',
      summary: '기본 화자 9종과 감정 지시문으로 참조 녹음 없이 바로 대사를 합성합니다.',
    };
  }
  if (key.includes('qwen3-1.7b-base') || key.includes('qwen3-tts')) {
    return {
      roleTag: '목소리 복제용',
      recommendedBadge: '추천',
      summary: '짧은 목소리 샘플을 등록하면 캐릭터가 그 목소리로 한국어 대사를 자연스럽게 복제합니다.',
    };
  }
  if (key.includes('zonos')) {
    return {
      roleTag: '목소리 복제용',
      recommendedBadge: '추천',
      summary: '10~30초 내 목소리 샘플을 올리면 캐릭터가 그 목소리로 한국어 대사를 자연스럽게 따라 말합니다.',
    };
  }
  if (key.includes('supertonic')) {
    return {
      roleTag: '기본 한국어 목소리 10종용',
      recommendedBadge: '추천',
      summary: '별도 녹음이나 파일 없이도 바로 쓸 수 있는 자연스러운 기본 한국어 목소리 10종을 제공합니다.',
    };
  }
  if (key.includes('qwen3-asr') || key.includes('qwen3_asr')) {
    return {
      roleTag: '내 말 받아쓰기용',
      recommendedBadge: '추천 · 고정밀',
      summary: '마이크로 말한 한국어와 여러 언어를 가장 높은 정확도로 글자로 바꿔주는 음성 인식 모델입니다.',
    };
  }
  if (key.includes('streaming-zipformer')) {
    return {
      roleTag: '실시간 받아쓰기용',
      recommendedBadge: '추천 · 실시간',
      summary: '말하는 동시에 글자가 바로 입력되는 가벼운 실시간 한국어 받아쓰기 모델입니다.',
    };
  }
  if (key.includes('zipformer')) {
    return {
      roleTag: '빠른 받아쓰기용',
      recommendedBadge: '추천 · 경량',
      summary: '용량이 작고 반응 속도가 빨라 일상적인 한국어 말하기 입력에 가장 가볍게 쓸 수 있습니다.',
    };
  }
  if (key.includes('whisper')) {
    return {
      roleTag: '다국어·소음 받아쓰기용',
      summary: '외국어가 섞이거나 주변 소음이 있는 환경에서도 문장을 안정적으로 받아쓰는 음성 인식 모델입니다.',
    };
  }
  if (key.includes('sensevoice')) {
    return {
      roleTag: '다국어 빠른 받아쓰기용',
      summary: '한국어·영어·일본어 등 여러 언어를 빠르게 글자로 바꿔주는 경량 다국어 음성 인식 모델입니다.',
    };
  }
  if (key.includes('silero') || key.includes('vad')) {
    return {
      roleTag: '말끝 자동 감지용',
      recommendedBadge: '추천',
      summary: '말소리가 시작되고 끝나는 시점을 자동으로 감지해 무음 구간을 걸러내어 받아쓰기 정확도를 높여줍니다.',
    };
  }
  if (key.includes('audiocpp') || key.includes('audio.cpp')) {
    return {
      roleTag: '복제 실행 엔진',
      recommendedBadge: '필수',
      summary: 'VoxCPM2 및 Qwen3-TTS 음성 모델을 실행하는 핵심 엔진입니다. 모델 설치 시 자동으로 함께 준비됩니다.',
    };
  }
  if (key.includes('sherpa')) {
    return {
      roleTag: '기본 음성·인식 엔진',
      recommendedBadge: '필수',
      summary: '기본 한국어 목소리 10종과 받아쓰기 모델을 실행하는 핵심 엔진입니다.',
    };
  }
  switch ((model.category || model.kind || '').toLowerCase()) {
    case 'tts':
      return {
        roleTag: '목소리 합성용',
        ...(model.recommended ? { recommendedBadge: '추천' } : {}),
        summary: '대화 문장을 자연스러운 목소리로 읽어주는 음성 합성 모델입니다.',
      };
    case 'stt':
      return {
        roleTag: '내 말 받아쓰기용',
        ...(model.recommended ? { recommendedBadge: '추천' } : {}),
        summary: '마이크로 말한 내용을 글자로 바꿔 채팅 입력창에 넣어주는 음성 인식 모델입니다.',
      };
    case 'vad':
      return {
        roleTag: '말끝 자동 감지용',
        recommendedBadge: '추천',
        summary: '사람 목소리가 나오는 구간만 자동으로 골라 받아쓰기 품질을 높여줍니다.',
      };
    case 'runtime':
      return {
        roleTag: '실행 엔진',
        summary: '음성 모델을 실행하는 데 필요한 기본 엔진입니다.',
      };
    default:
      return {
        roleTag: '음성 모델',
        summary: '음성 합성과 인식 기능에 사용되는 음성 모델입니다.',
      };
  }
}

function buildOptimalVoiceRoutingPatchForModel(
  target: 'android' | 'pc',
  modelId: string
): Partial<RonaVoiceRoutingConfig> {
  const id = (modelId || '').toLowerCase();
  const base: Partial<RonaVoiceRoutingConfig> = {
    enabled: true,
    koreanLanguageLock: true,
  };
  if (target === 'android') {
    if (id.includes('voxcpm2')) {
      return { ...base, ttsProvider: 'ondevice_voxcpm2_tts', supertonicSteps: 6 };
    }
    if (id.includes('qwen3-tts') || id.includes('tts-qwen3')) {
      return { ...base, ttsProvider: 'ondevice_qwen3_tts_clone', supertonicSteps: 6 };
    }
    if (id.includes('zonos')) {
      return { ...base, ttsProvider: 'ondevice_zonos3_clone', supertonicSteps: 6 };
    }
    if (id.includes('qwen3-asr') || id.includes('qwen3_asr')) {
      return { ...base, sttProvider: 'ondevice_sherpa_qwen3_asr' };
    }
    if (id.includes('streaming-zipformer')) {
      return { ...base, sttProvider: 'ondevice_sherpa_streaming_ko' };
    }
    if (id.includes('zipformer')) {
      return { ...base, sttProvider: 'ondevice_sherpa_zipformer_ko' };
    }
    if (id.includes('sensevoice')) {
      return { ...base, sttProvider: 'ondevice_sherpa_sensevoice_ko' };
    }
    return base;
  }

  // PC environment optimal defaults
  if (id.includes('voxcpm2')) {
    return { ...base, ttsProvider: 'pc_voxcpm2_tts', supertonicSteps: 8 };
  }
  if (id.includes('qwen3-1.7b') || id.includes('qwen3-tts') || id.includes('tts-qwen3')) {
    return { ...base, ttsProvider: 'pc_qwen3_tts_clone', supertonicSteps: 8 };
  }
  if (id.includes('zonos')) {
    return { ...base, ttsProvider: 'pc_zonos3_clone', supertonicSteps: 8 };
  }
  if (id.includes('supertonic')) {
    return { ...base, ttsProvider: 'pc_supertonic3_ko', supertonicSteps: 8 };
  }
  if (id.includes('qwen3')) {
    return { ...base, sttProvider: 'pc_qwen3_asr' };
  }
  if (id.includes('whisper')) {
    return { ...base, sttProvider: 'pc_whisper_ko' };
  }
  return { ...base, supertonicSteps: 8 };
}

function describeVoiceModelRole(model: { id?: string; name?: string; category?: string; kind?: string }): string {
  return describeVoiceModelGuide(model).summary;
}

function describeCharacterVoice(
  ch: RonaVoiceCharacterItem,
  allBankVoices: RonaVoiceBankEntry[],
  elVoices: RonaElevenLabsAccountVoice[],
  routing: RonaVoiceRoutingConfig
): { label: string; kind: 'cloned' | 'custom' | 'elevenlabs' | 'preset' | 'inherit' } {
  const p = ch.voiceProfile;
  if (!p || p.mode === 'inherit') {
    return { label: '기본 목소리 따름', kind: 'inherit' };
  }
  if (p.mode === 'custom_voice' || p.customVoiceSpeaker) {
    return {
      label: p.customVoiceSpeaker ? `${p.customVoiceSpeaker} 커스텀 보이스` : p.sampleLabel || '커스텀 보이스',
      kind: 'custom',
    };
  }
  if (p.mode === 'cloned_voice') {
    const matched = allBankVoices.find(
      (v) =>
        (v.source === 'local' &&
          (v.id === p.localVoiceBlobId || (Boolean(v.pcVoiceId) && v.pcVoiceId === p.voiceBankId))) ||
        (v.source === 'pc' && v.id === p.voiceBankId)
    );
    return { label: matched?.name || p.sampleLabel || '내 목소리', kind: 'cloned' };
  }
  if (p.mode === 'elevenlabs_direct') {
    const matched = elVoices.find((v) => v.voiceId === p.elevenLabsVoiceId);
    return { label: matched?.name || p.sampleLabel || '일레븐랩스', kind: 'elevenlabs' };
  }
  const spk = p.supertonicSpeakerId ?? routing.supertonicSpeakerId ?? 0;
  return { label: `기본 한국어 ${spk + 1}`, kind: 'preset' };
}

const PlaybackElapsedTimer: React.FC<{ active: boolean }> = React.memo(({ active }) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!active) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setElapsedSec((Date.now() - started) / 1000);
    }, 250);
    return () => window.clearInterval(timer);
  }, [active]);
  return (
    <span className="font-mono text-[12px] font-semibold text-[var(--kora-text-muted)] tabular-nums">
      {formatElapsedTime(elapsedSec)}
    </span>
  );
});

const DEFAULT_ROUTING: RonaVoiceRoutingConfig = {
  enabled: true,
  sttProvider: 'auto_korean_best',
  ttsProvider: 'auto_korean_best',
  koreanLanguageLock: true,
  readNarrationByDefault: false,
  quoteFilter: 'none',
  previewSampleText: DEFAULT_PREVIEW_SAMPLE,
  autoPlayAssistantReplies: false,
  minStreamCharsBeforeTts: 30,
  supertonicSpeakerId: 0,
  supertonicSteps: 6,
  externalCloneApiUrl: '',
  externalCloneApiFormat: 'openai_speech',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: '',
  elevenLabsVoiceName: '',
  elevenLabsModelId: 'eleven_flash_v2_5',
  defaultClonedVoiceBankId: '',
  defaultClonedLocalVoiceBlobId: '',
  defaultClonedVoiceName: '',
  defaultClonedPromptText: '',
};

interface VoiceEmotionTestChip {
  key: string;
  label: string;
  hint: string;
  sensitive?: boolean;
}

const VOICE_EMOTION_TEST_CHIPS: ReadonlyArray<VoiceEmotionTestChip> = [
  { key: 'neutral', label: '기본', hint: '기본 속도 · 톤 그대로 재생' },
  { key: 'happy', label: '기쁨', hint: '경쾌하고 밝은 호흡 · +6% 속도' },
  { key: 'laugh', label: '웃음', hint: '환한 웃음 · 오디오 태그 연동' },
  { key: 'sad', label: '슬픔', hint: '차분하고 여운 있는 호흡 · -8% 속도' },
  { key: 'angry', label: '화남', hint: '또렷하고 힘 있는 발화 · +6% 속도' },
  { key: 'contempt', label: '경멸', hint: '차갑고 절제된 톤 · -6% 속도' },
  { key: 'shy', label: '수줍음', hint: '속삭이듯 조심스러운 호흡' },
  { key: 'surprised', label: '놀람', hint: '탄력 있고 빠른 반응 · +8% 속도' },
  { key: 'serious', label: '진지', hint: '낮고 또박또박한 톤 · -5% 속도' },
  { key: 'seductive', label: '유혹', hint: '나직하고 여유로운 호흡 · -8% 속도', sensitive: true },
  { key: 'intimate', label: '밀착', hint: '속삭이듯 잔잔한 호흡', sensitive: true },
];

/**
 * Piecewise linear speed slider mapping so 50% center (pos=100) === 1.00x exactly:
 * - 0..100  -> 0.50x .. 1.00x
 * - 100..200 -> 1.00x .. 2.00x
 */
function speedToSliderPos(speed: number): number {
  const clamped = Math.max(0.5, Math.min(2.0, Number.isFinite(speed) ? speed : 1.0));
  if (clamped <= 1.0) {
    return Math.round(((clamped - 0.5) / 0.5) * 100);
  }
  return Math.round(100 + ((clamped - 1.0) / 1.0) * 100);
}

function sliderPosToSpeed(pos: number): number {
  const clamped = Math.max(0, Math.min(200, Number.isFinite(pos) ? pos : 100));
  if (clamped <= 100) {
    return Number((0.5 + (clamped / 100) * 0.5).toFixed(2));
  }
  return Number((1.0 + ((clamped - 100) / 100) * 1.0).toFixed(2));
}

export const App: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioPlaybackGenRef = useRef(0);
  const designGenRef = useRef(0);
  const customGenRef = useRef(0);
  const rawBufferRef = useRef<{ buffer: ArrayBuffer; fileName: string; mimeType: string } | null>(null);
  const sampleDebounceRef = useRef<number | null>(null);
  const sampleInitializedRef = useRef(false);
  const autoFetchedElKeyRef = useRef<string>('');
  const lastSyncedElKeyRef = useRef<string>('');
  const toastTimerRef = useRef<number | null>(null);
  const copyPathTimerRef = useRef<number | null>(null);
  const elSliderDebounceRef = useRef<number | null>(null);
  const pendingElRoutingPatchRef = useRef<Partial<RonaVoiceRoutingConfig>>({});
  const createdAudioUrlsRef = useRef<Set<string>>(new Set());
  const designAudioUrlRef = useRef<string | null>(null);
  const customAudioUrlRef = useRef<string | null>(null);
  const latestCharactersRef = useRef<RonaVoiceCharacterItem[]>([]);
  const charProfileSaveSeqRef = useRef<Map<string, number>>(new Map());
  const cancelSynthRequestedRef = useRef(false);
  const anySynthActiveRef = useRef(false);

  const [mainTab, setMainTab] = useState<MainTab>('my_voices');
  const [createMode, setCreateMode] = useState<VoiceCreateMode>('design');
  const [loading, setLoading] = useState(true);

  // Voice Design state
  const [designDescription, setDesignDescription] = useState(DEFAULT_VOICE_DESIGN_DESCRIPTION);
  const [designSampleText, setDesignSampleText] = useState(DEFAULT_VOICE_DESIGN_SAMPLE_TEXT);
  const [designSpeed, setDesignSpeed] = useState(1.0);
  const [designBusy, setDesignBusy] = useState(false);
  const [designSaving, setDesignSaving] = useState(false);
  const [designSaveName, setDesignSaveName] = useState('');
  const [designResult, setDesignResult] = useState<{
    audioBase64: string;
    mimeType: string;
    durationSec: number;
    promptText: string;
  } | null>(null);
  const [designPlaying, setDesignPlaying] = useState(false);

  // Custom Voice state
  const [customSpeakerId, setCustomSpeakerId] = useState<Qwen3CustomSpeakerMeta['id']>('Sohee');
  const [customInstruction, setCustomInstruction] = useState('');
  const [customPreviewText, setCustomPreviewText] = useState(DEFAULT_CUSTOM_VOICE_PREVIEW_TEXT);
  const [customPreviewBusy, setCustomPreviewBusy] = useState(false);
  const [customApplying, setCustomApplying] = useState(false);
  const [customPlaying, setCustomPlaying] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [testTextOpen, setTestTextOpen] = useState(false);
  const [testEmotionKey, setTestEmotionKey] = useState<string>('neutral');
  const [preferredTarget, setPreferredTarget] = useState<VoiceExecutionTarget>(loadInitialExecutionTarget);
  const preferredTargetRef = useRef<VoiceExecutionTarget>(preferredTarget);
  preferredTargetRef.current = preferredTarget;
  const isMobileAppRef = useRef(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [copiedPathId, setCopiedPathId] = useState<string | null>(null);

  // Rename dialog state
  const [renameTarget, setRenameTarget] = useState<RonaVoiceBankEntry | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);

  // 2-step delete confirmation state for voice bank entries
  const [deleteVoiceTarget, setDeleteVoiceTarget] = useState<RonaVoiceBankEntry | null>(null);
  const [deletingVoice, setDeletingVoice] = useState(false);

  // 2-step delete confirmation state for voice models
  const [deleteVoiceModelTarget, setDeleteVoiceModelTarget] = useState<{
    target: 'pc' | 'android';
    id: string;
    name: string;
    sizeLabel?: string;
  } | null>(null);
  const [deletingVoiceModel, setDeletingVoiceModel] = useState(false);

  const [status, setStatus] = useState<RonaVoiceStatusSnapshot | null>(null);
  const [catalog, setCatalog] = useState<RonaVoiceCatalogSnapshot | null>(null);
  const [routing, setRouting] = useState<RonaVoiceRoutingConfig>(DEFAULT_ROUTING);
  const [pcVoices, setPcVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [localVoices, setLocalVoices] = useState<RonaVoiceBankEntry[]>([]);
  const [pcBankReady, setPcBankReady] = useState(false);
  const [pcBankFolderPath, setPcBankFolderPath] = useState<string>('');
  const [characters, setCharacters] = useState<RonaVoiceCharacterItem[]>([]);
  latestCharactersRef.current = characters;
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const userManuallySelectedCharRef = useRef(false);
  const activeChatCharIdRef = useRef<string>('');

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
  const [elApiKeyVisible, setElApiKeyVisible] = useState(false);
  const [elApiKeySaving, setElApiKeySaving] = useState(false);
  const [elVoices, setElVoices] = useState<RonaElevenLabsAccountVoice[]>([]);
  const [elModels, setElModels] = useState<RonaElevenLabsModelInfo[]>([...ELEVENLABS_STATIC_MODELS]);
  const [elVoicesLoading, setElVoicesLoading] = useState(false);
  const [elFilterTab, setElFilterTab] = useState<'custom' | 'all'>('custom');
  const [elSearchQuery, setElSearchQuery] = useState('');
  const [elPlayingVoiceId, setElPlayingVoiceId] = useState<string | null>(null);
  const [elSavingVoiceId, setElSavingVoiceId] = useState<string | null>(null);

  // Playback & model installation state
  const [sampleText, setSampleText] = useState<string>(loadInitialPreviewSample);
  const [synthesizing, setSynthesizing] = useState(false);
  anySynthActiveRef.current = synthesizing || designBusy || customPreviewBusy;
  const [playingOriginalId, setPlayingOriginalId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [androidQwen3InstallingId, setAndroidQwen3InstallingId] = useState<string | null>(null);
  const [androidInstallingId, setAndroidInstallingId] = useState<string | null>(null);
  const [pcInstallingId, setPcInstallingId] = useState<string | null>(null);

  const selectedCharacter = useMemo(
    () => characters.find((c) => c.id === selectedCharId) || characters[0] || null,
    [characters, selectedCharId]
  );

  const activeProfile: RonaCharacterVoiceProfile = selectedCharacter?.voiceProfile ?? { mode: 'inherit' };

  useEffect(() => {
    const sp = selectedCharacter?.voiceProfile?.customVoiceSpeaker;
    if (sp) {
      const matched = QWEN3_CUSTOM_SPEAKERS.find(
        (s) => s.id.toLowerCase() === sp.trim().toLowerCase()
      );
      if (matched) setCustomSpeakerId(matched.id);
    }
    setCustomInstruction(selectedCharacter?.voiceProfile?.customVoiceInstruction || '');
  }, [
    selectedCharacter?.id,
    selectedCharacter?.voiceProfile?.customVoiceSpeaker,
    selectedCharacter?.voiceProfile?.customVoiceInstruction,
  ]);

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

  const revokeTrackedAudioUrl = useCallback((url: string | null) => {
    if (!url) return;
    createdAudioUrlsRef.current.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }, []);

  const createTrackedAudioUrl = useCallback((base64: string, mimeType = 'audio/wav'): string => {
    const url = base64ToBlobUrl(base64, mimeType);
    createdAudioUrlsRef.current.add(url);
    return url;
  }, []);

  const stopOriginalAudio = useCallback(() => {
    audioPlaybackGenRef.current += 1;
    const prev = previewAudioRef.current;
    previewAudioRef.current = null;
    if (prev) {
      try {
        prev.onended = null;
        prev.onerror = null;
        prev.pause();
        prev.src = '';
      } catch {}
    }
    setPlayingOriginalId(null);
    setElPlayingVoiceId(null);
    setStagedPlaying(false);
    setDesignPlaying(false);
    setCustomPlaying(false);
  }, []);

  const syncTheme = useCallback(async (): Promise<string> => {
    try {
      const [info, activeChat] = await Promise.all([
        window.rona?.info?.get?.().catch(() => null),
        window.rona?.characters?.getActiveChat?.().catch(() => null),
      ]);
      if (info?.theme) {
        const isDark = info.theme === 'dark';
        document.documentElement.classList.toggle('dark', isDark);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
        } catch {}
      }
      if (info?.palette === 'arona' || info?.palette === 'plana') {
        document.documentElement.dataset.palette = info.palette;
        try {
          window.localStorage.setItem(PALETTE_STORAGE_KEY, info.palette);
        } catch {}
      }
      const lp = info?.launchPayload as { characterId?: string } | undefined;
      const activeId = (lp?.characterId || activeChat?.characterId || '').trim();
      if (activeId) {
        activeChatCharIdRef.current = activeId;
        if (!userManuallySelectedCharRef.current) {
          setSelectedCharId(activeId);
        }
      }
      return activeId;
    } catch {
      /* standalone preview */
      return '';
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
        if (window.rona?.voice?.listElevenLabsModels) {
          void window.rona.voice
            .listElevenLabsModels({ apiKey: key, forceRefresh: opts?.forceRefresh === true })
            .then((mRes) => {
              if (mRes?.ok && Array.isArray(mRes.models) && mRes.models.length > 0) {
                setElModels(mRes.models);
              }
            })
            .catch(() => {});
        }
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

  const refreshAll = useCallback(async (quiet = false, preferredCharId = '') => {
    if (!window.rona?.voice) {
      setLoading(false);
      return;
    }
    if (!quiet) setLoading(true);
    try {
      const [st, cat, bank, rt, chars, activeChat] = await Promise.all([
        window.rona.voice.getStatus().catch(() => null),
        window.rona.voice.getCatalog().catch(() => null),
        window.rona.voice.listVoiceBank().catch(() => null),
        window.rona.voice.getRouting().catch(() => null),
        window.rona.voice.listCharacters().catch(() => [] as RonaVoiceCharacterItem[]),
        window.rona?.characters?.getActiveChat?.().catch(() => null),
      ]);
      if (st) {
        setStatus(st);
        setSynthesizing(Boolean(st.ttsState?.speaking));
        if (st.pcVoiceBankFolder) setPcBankFolderPath(st.pcVoiceBankFolder);
      }
      if (cat) setCatalog(cat);
      if (bank) {
        setPcBankReady(Boolean(bank.pcReady));
        setPcVoices(Array.isArray(bank.pcVoices) ? bank.pcVoices : []);
        setLocalVoices(Array.isArray(bank.localVoices) ? bank.localVoices : []);
        if (bank.folderPath) setPcBankFolderPath(bank.folderPath);
      }
      if (rt) {
        const normalizedRt: RonaVoiceRoutingConfig = {
          ...DEFAULT_ROUTING,
          ...rt,
          elevenLabsModelId: normalizeElevenLabsModel(rt.elevenLabsModelId),
        };
        setRouting(normalizedRt);
        const storedTarget = readStoredExecutionTarget();
        if (storedTarget) {
          setPreferredTarget(storedTarget);
        } else if (normalizedRt.ttsProvider.startsWith('ondevice_')) {
          setPreferredTarget('phone');
          try {
            window.localStorage.setItem(EXECUTION_TARGET_STORAGE_KEY, 'phone');
          } catch {}
        } else if (normalizedRt.ttsProvider.startsWith('pc_')) {
          setPreferredTarget('pc');
          try {
            window.localStorage.setItem(EXECUTION_TARGET_STORAGE_KEY, 'pc');
          } catch {}
        }
        const syncedKey = (normalizedRt.elevenLabsApiKey || '').trim();
        if (syncedKey && lastSyncedElKeyRef.current !== syncedKey) {
          lastSyncedElKeyRef.current = syncedKey;
          setElApiKey((prev) => (prev === syncedKey ? prev : syncedKey));
        } else if (syncedKey) {
          setElApiKey((prev) => (prev ? prev : syncedKey));
        }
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
        latestCharactersRef.current = chars;
        setCharacters(chars);
        const liveActiveChatId = (activeChat?.characterId || '').trim();
        if (liveActiveChatId) {
          activeChatCharIdRef.current = liveActiveChatId;
        }
        const preferredActiveId =
          (preferredCharId && chars.some((c) => c.id === preferredCharId) ? preferredCharId : '') ||
          (liveActiveChatId && chars.some((c) => c.id === liveActiveChatId) ? liveActiveChatId : '') ||
          (activeChatCharIdRef.current && chars.some((c) => c.id === activeChatCharIdRef.current)
            ? activeChatCharIdRef.current
            : '');
        setSelectedCharId((prev) => {
          if (userManuallySelectedCharRef.current && prev && chars.some((c) => c.id === prev)) {
            return prev;
          }
          if (preferredActiveId) {
            return preferredActiveId;
          }
          return prev && chars.some((c) => c.id === prev) ? prev : chars[0]?.id || '';
        });
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unsubTheme = window.rona?.ui?.onThemeChange?.((theme, palette) => {
      const isDark = theme === 'dark';
      document.documentElement.classList.toggle('dark', isDark);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
      } catch {}
      if (palette === 'arona' || palette === 'plana') {
        document.documentElement.dataset.palette = palette;
        try {
          window.localStorage.setItem(PALETTE_STORAGE_KEY, palette);
        } catch {}
      }
    });
    void (async () => {
      const initialActiveCharId = await syncTheme();
      if (cancelled) return;
      await refreshAll(false, initialActiveCharId);
    })();
    return () => {
      cancelled = true;
      unsubTheme?.();
    };
  }, [syncTheme, refreshAll]);

  // Clear anchor ref when menu closes
  useEffect(() => {
    if (!openMenuKey) setMenuAnchorEl(null);
  }, [openMenuKey]);

  const isAnyAudioActive =
    synthesizing ||
    Boolean(playingOriginalId) ||
    Boolean(elPlayingVoiceId) ||
    stagedPlaying ||
    designPlaying ||
    customPlaying;

  const pendingPcInstallRef = useRef<{ id: string; name: string } | null>(null);
  const lastAppliedPcFinishAtRef = useRef<number>(0);

  const pcDownloadRunning = Boolean(status?.pcInstallStatus?.running || catalog?.pcInstallStatus?.running);
  const androidDownloadRunning = Boolean(
    status?.androidDownload?.active ||
      status?.androidQwen3Tts?.activeDownload?.active ||
      status?.androidZonosDownload?.active ||
      androidInstallingId ||
      androidQwen3InstallingId
  );

  useEffect(() => {
    if (!pcDownloadRunning && !androidDownloadRunning) return;
    let cancelled = false;
    let timerId: number | null = null;
    let consecutiveErrors = 0;
    const BACKOFF_MS = [5000, 15000, 60000];

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        void tick();
      }, delayMs);
    };

    const tick = async () => {
      if (cancelled) return;
      if (document.visibilityState !== 'visible') return;
      try {
        const [st, cat] = await Promise.all([
          window.rona.voice.getStatus(),
          window.rona.voice.getCatalog(),
        ]);
        if (cancelled) return;
        consecutiveErrors = 0;
        setStatus(st);
        setCatalog(cat);

        const pcSt = st.pcInstallStatus || cat.pcInstallStatus || null;
        if (!pcSt?.running) {
          setPcInstallingId(null);
          const pending = pendingPcInstallRef.current;
          const finishMarker =
            typeof pcSt?.finishedAt === 'number' && pcSt.finishedAt > 0
              ? pcSt.finishedAt
              : Date.now();
          const completedOk =
            !pcSt?.error &&
            !pcSt?.cancelled &&
            ((pcSt?.completedIds && pcSt.completedIds.length > 0) || Boolean(pending));

          if (completedOk && finishMarker !== lastAppliedPcFinishAtRef.current && (pending || pcSt?.completedIds?.length)) {
            lastAppliedPcFinishAtRef.current = finishMarker;
            const completedList = pcSt?.completedIds || (pending ? [pending.id] : []);
            const primaryModelId =
              pending?.id ||
              completedList.find((id) => !id.startsWith('runtime-')) ||
              completedList[0] ||
              pcSt?.artifactId ||
              '';
            const displayName = pending?.name || pcSt?.artifactName || '음성 모델';
            pendingPcInstallRef.current = null;
            const keepPhoneSelection = isMobileAppRef.current && preferredTargetRef.current === 'phone';
            if (keepPhoneSelection) {
              showToast(`${displayName} PC 모델 설치 완료 · PC 모드 전환 시 바로 사용할 수 있습니다`);
            } else {
              const optimalPatch = buildOptimalVoiceRoutingPatchForModel('pc', primaryModelId);
              const updatedRt = await window.rona.voice.updateRouting(optimalPatch).catch(() => null);
              if (updatedRt) {
                setRouting((prev) => ({
                  ...prev,
                  ...updatedRt,
                  elevenLabsModelId: normalizeElevenLabsModel(updatedRt.elevenLabsModelId),
                }));
              }
              showToast(`${displayName} 설치 완료 · 최적 설정이 자동 적용되었습니다`);
            }
          } else if (pcSt?.error) {
            pendingPcInstallRef.current = null;
            showToast(pcSt.error, true);
          } else if (pcSt?.cancelled) {
            pendingPcInstallRef.current = null;
          }
        }
        if (!st.androidDownload?.active) setAndroidInstallingId(null);
        if (!st.androidQwen3Tts?.activeDownload?.active) setAndroidQwen3InstallingId(null);

        if (
          st.pcInstallStatus?.running ||
          st.androidDownload?.active ||
          st.androidQwen3Tts?.activeDownload?.active ||
          st.androidZonosDownload?.active
        ) {
          scheduleNext(1200);
        }
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors <= BACKOFF_MS.length) {
          scheduleNext(BACKOFF_MS[consecutiveErrors - 1]);
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        consecutiveErrors = 0;
        void tick();
      } else if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    scheduleNext(1000);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [pcDownloadRunning, androidDownloadRunning, showToast]);

  // Dedicated cleanup for staged blobUrl so changing staged audio does not cancel timers
  useEffect(() => {
    const url = staged?.blobUrl;
    if (!url) return;
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    };
  }, [staged?.blobUrl]);

  // Dedicated unmount cleanup for timers, audio URLs, buffers, and active synthesis
  useEffect(() => {
    return () => {
      if (sampleDebounceRef.current !== null) {
        window.clearTimeout(sampleDebounceRef.current);
        sampleDebounceRef.current = null;
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (copyPathTimerRef.current !== null) {
        window.clearTimeout(copyPathTimerRef.current);
        copyPathTimerRef.current = null;
      }
      if (elSliderDebounceRef.current !== null) {
        window.clearTimeout(elSliderDebounceRef.current);
        elSliderDebounceRef.current = null;
      }
      const pendingPatch = pendingElRoutingPatchRef.current;
      pendingElRoutingPatchRef.current = {};
      if (Object.keys(pendingPatch).length > 0 && window.rona?.voice) {
        void window.rona.voice.updateRouting(pendingPatch).catch(() => undefined);
      }
      rawBufferRef.current = null;
      designGenRef.current += 1;
      customGenRef.current += 1;
      cancelSynthRequestedRef.current = true;
      stopOriginalAudio();
      for (const url of createdAudioUrlsRef.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      }
      createdAudioUrlsRef.current.clear();
      designAudioUrlRef.current = null;
      customAudioUrlRef.current = null;
      if (anySynthActiveRef.current) {
        void window.rona?.voice?.stopSpeak?.().catch(() => undefined);
      }
    };
  }, [stopOriginalAudio]);

  const updateRoutingPatch = useCallback(async (patch: Partial<RonaVoiceRoutingConfig>) => {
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
  }, [showToast]);

  const scheduleDebouncedRoutingPatch = useCallback(
    (patch: Partial<RonaVoiceRoutingConfig>, delayMs = 250) => {
      setRouting((prev) => ({ ...prev, ...patch }));
      pendingElRoutingPatchRef.current = { ...pendingElRoutingPatchRef.current, ...patch };
      if (elSliderDebounceRef.current !== null) {
        window.clearTimeout(elSliderDebounceRef.current);
      }
      elSliderDebounceRef.current = window.setTimeout(() => {
        elSliderDebounceRef.current = null;
        const toFlush = pendingElRoutingPatchRef.current;
        pendingElRoutingPatchRef.current = {};
        if (Object.keys(toFlush).length > 0) {
          void updateRoutingPatch(toFlush);
        }
      }, delayMs);
    },
    [updateRoutingPatch]
  );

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
    const charId = selectedCharacter.id;
    const latestChar =
      latestCharactersRef.current.find((c) => c.id === charId) || selectedCharacter;
    const prevProfile = latestChar.voiceProfile;
    const nextProfile: RonaCharacterVoiceProfile = {
      ...(prevProfile ?? { mode: 'inherit' }),
      ...patch,
    };
    const seq = (charProfileSaveSeqRef.current.get(charId) ?? 0) + 1;
    charProfileSaveSeqRef.current.set(charId, seq);

    const optimisticList = latestCharactersRef.current.map((c) =>
      c.id === charId ? { ...c, voiceProfile: nextProfile } : c
    );
    latestCharactersRef.current = optimisticList;
    setCharacters(optimisticList);

    try {
      const res = await window.rona.voice.updateCharacterVoice(charId, nextProfile);
      if (!res || res.ok === false) {
        throw new Error('캐릭터 목소리 저장에 실패했습니다.');
      }
      if (charProfileSaveSeqRef.current.get(charId) === seq && res.character) {
        const updatedList = latestCharactersRef.current.map((c) =>
          c.id === charId ? res.character! : c
        );
        latestCharactersRef.current = updatedList;
        setCharacters(updatedList);
      }
    } catch (err) {
      if (charProfileSaveSeqRef.current.get(charId) === seq) {
        const rolledBackList = latestCharactersRef.current.map((c) =>
          c.id === charId ? { ...c, voiceProfile: prevProfile } : c
        );
        latestCharactersRef.current = rolledBackList;
        setCharacters(rolledBackList);
      }
      showToast(err instanceof Error ? err.message : '캐릭터 목소리 저장에 실패했습니다.', true);
    }
  };

  const pcArtifacts = catalog?.pcArtifacts || [];
  const androidModels = catalog?.androidModels || status?.sherpaStatus?.models || [];
  const pcAudioRaw = (status?.pcAudioStatus || null) as Record<string, unknown> | null;
  const pcAudioModels = Array.isArray(pcAudioRaw?.models)
    ? (pcAudioRaw.models as PcAudioModelInfo[])
    : [];

  const mergedPcModels = useMemo<PcAudioModelInfo[]>(() => {
    const byId = new Map<string, PcAudioModelInfo>();
    for (const m of pcAudioModels) {
      if (m && m.id) byId.set(m.id, m);
    }
    for (const art of pcArtifacts) {
      const prev = byId.get(art.id);
      if (prev) {
        byId.set(art.id, {
          ...prev,
          hiddenInUi: prev.hiddenInUi ?? art.hiddenInUi,
          uiScope: prev.uiScope ?? art.uiScope,
          sizeHint: prev.sizeHint || art.sizeHint,
          sizeBytes: prev.sizeBytes || art.sizeBytes,
          path: prev.path || art.path,
          category: prev.category || art.kind,
        });
      } else {
        byId.set(art.id, {
          id: art.id,
          name: art.name,
          category: art.kind,
          hiddenInUi: art.hiddenInUi,
          uiScope: art.uiScope,
          installed: Boolean(art.installed),
          active: Boolean(art.active),
          status: art.installed ? 'ready' : 'not_installed',
          sizeHint: art.sizeHint,
          sizeBytes: art.sizeBytes,
          path: art.path,
        });
      }
    }
    const preferredOrder: Record<string, number> = {
      'tts-voxcpm2-q8': -1,
      'tts-qwen3-1.7b-base': 0,
      'stt-qwen3-asr-0.6b': 1,
      'stt-whisper-ko-turbo': 2,
      'tts-qwen3-1.7b-voicedesign': 3,
      'tts-qwen3-1.7b-customvoice': 4,
      'runtime-audiocpp': 5,
      'runtime-sherpa-onnx': 6,
    };
    return Array.from(byId.values()).sort((a, b) => {
      const oa = preferredOrder[a.id] ?? 10;
      const ob = preferredOrder[b.id] ?? 10;
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [pcAudioModels, pcArtifacts]);

  const visiblePcModels = useMemo<PcAudioModelInfo[]>(
    () =>
      mergedPcModels.filter(
        (m) =>
          !m.hiddenInUi &&
          (m.category || '').toLowerCase() !== 'runtime' &&
          m.uiScope !== 'runtime' &&
          m.uiScope !== 'voice_create' &&
          m.id !== 'runtime-audiocpp' &&
          m.id !== 'runtime-sherpa-onnx' &&
          m.id !== 'tts-qwen3-1.7b-voicedesign' &&
          m.id !== 'tts-qwen3-1.7b-customvoice'
      ),
    [mergedPcModels]
  );

  const pcVoiceDesignModel = useMemo(
    () => mergedPcModels.find((m) => m.id === 'tts-qwen3-1.7b-voicedesign') || null,
    [mergedPcModels]
  );
  const pcCustomVoiceModel = useMemo(
    () => mergedPcModels.find((m) => m.id === 'tts-qwen3-1.7b-customvoice') || null,
    [mergedPcModels]
  );
  const pcVoiceDesignInstalled = Boolean(
    pcVoiceDesignModel?.installed ||
      (pcAudioRaw?.qwen3Tts as { voiceDesignInstalled?: boolean } | undefined)?.voiceDesignInstalled
  );
  const pcCustomVoiceInstalled = Boolean(
    pcCustomVoiceModel?.installed ||
      (pcAudioRaw?.qwen3Tts as { customVoiceInstalled?: boolean } | undefined)?.customVoiceInstalled
  );

  const pcVoxCpm2Artifact = useMemo(
    () =>
      pcArtifacts.find((a) => a.id === 'tts-voxcpm2-q8') ||
      mergedPcModels.find((m) => m.id === 'tts-voxcpm2-q8') ||
      null,
    [pcArtifacts, mergedPcModels]
  );
  const pcVoxCpm2Installed = Boolean(
    pcVoxCpm2Artifact?.installed ||
      (pcAudioRaw?.voxcpm2 as { installed?: boolean } | undefined)?.installed ||
      Boolean(
        (pcAudioRaw?.engines as { tts?: { voxcpm2_tts?: { available?: boolean } } } | undefined)?.tts
          ?.voxcpm2_tts?.available
      )
  );
  const qwenBaseArtifact = useMemo(
    () =>
      pcArtifacts.find((a) => a.id === 'tts-qwen3-1.7b-base') ||
      mergedPcModels.find((m) => m.id === 'tts-qwen3-1.7b-base') ||
      null,
    [pcArtifacts, mergedPcModels]
  );
  const pcQwenBaseInstalled = Boolean(
    qwenBaseArtifact?.installed ||
      (pcAudioRaw?.qwen3Tts as { baseInstalled?: boolean } | undefined)?.baseInstalled ||
      Boolean(
        (pcAudioRaw?.engines as { tts?: { qwen3_tts_clone?: { available?: boolean } } } | undefined)?.tts
          ?.qwen3_tts_clone?.available
      )
  );
  const androidQwen3Status = status?.androidQwen3Tts || catalog?.androidQwen3Tts || null;
  const androidVoxCpm2Installed = Boolean(
    androidQwen3Status?.voxcpm2Installed ||
      (androidQwen3Status?.models || []).some((m) => m.id === 'voxcpm2-q8' && m.installed)
  );
  const androidQwen3BaseInstalled = Boolean(
    androidQwen3Status?.baseInstalled ||
      androidQwen3Status?.base06bInstalled ||
      androidQwen3Status?.base17bInstalled
  );
  const androidQwen3VoiceDesignInstalled = Boolean(androidQwen3Status?.voiceDesignInstalled);
  const androidQwen3CustomVoiceInstalled = Boolean(androidQwen3Status?.customVoiceInstalled);
  const androidQwen3Dl = androidQwen3Status?.activeDownload || null;
  const androidQwen3Busy = Boolean(androidQwen3Dl?.active || androidQwen3InstallingId);

  const resolvePreferredCloneTtsProvider = useCallback(
    (usePc: boolean): RonaVoiceTtsProvider =>
      usePc
        ? pcVoxCpm2Installed
          ? 'pc_voxcpm2_tts'
          : 'pc_qwen3_tts_clone'
        : androidVoxCpm2Installed
          ? 'ondevice_voxcpm2_tts'
          : 'ondevice_qwen3_tts_clone',
    [pcVoxCpm2Installed, androidVoxCpm2Installed]
  );

  const mobileCoreModels = useMemo(() => {
    const qwen3List = androidQwen3Status?.models || [];
    const voxModel =
      qwen3List.find((m) => m.id === 'voxcpm2-q8') ||
      androidModels.find((m) => m.id === 'voxcpm2-q8') ||
      null;
    const base06 =
      qwen3List.find((m) => m.id === 'qwen3-tts-0.6b-base') ||
      androidModels.find((m) => m.id === 'qwen3-tts-0.6b-base') ||
      null;
    const base17 =
      qwen3List.find((m) => m.id === 'qwen3-tts-1.7b-base') ||
      androidModels.find((m) => m.id === 'qwen3-tts-1.7b-base') ||
      null;
    const base06Installed = Boolean(androidQwen3Status?.base06bInstalled || base06?.installed);
    const base17Installed = Boolean(androidQwen3Status?.base17bInstalled || base17?.installed);
    const activeBase = base06Installed
      ? base06
      : base17Installed
        ? base17
        : base06;
    const resolvedBaseId =
      activeBase?.id ||
      (base17Installed && !base06Installed ? 'qwen3-tts-1.7b-base' : 'qwen3-tts-0.6b-base');
    const asrModel =
      androidModels.find(
        (m) =>
          m.id === 'qwen3-asr-0.6b' ||
          m.id === 'stt-qwen3-asr-0.6b' ||
          (m.id || '').toLowerCase().includes('qwen3-asr')
      ) || null;
    const voxPrimaryItem = {
      id: 'voxcpm2-q8',
      name: 'VoxCPM2 한국어 자연 음성',
      description: describeVoiceModelRole({ id: 'voxcpm2-q8', name: 'VoxCPM2 한국어 자연 음성' }),
      roleTag: '48kHz 자연 음성 · 복제 · 디자인',
      sizeHint: voxModel?.sizeHint || '약 3.0 GB',
      sizeBytes: voxModel?.sizeBytes || 0,
      installed: androidVoxCpm2Installed || Boolean(voxModel?.installed),
      recommended: true,
      kind: 'qwen3_tts' as const,
      ttsProvider: 'ondevice_voxcpm2_tts' as RonaVoiceTtsProvider,
    };
    const basePrimaryItem =
      resolvedBaseId === 'qwen3-tts-1.7b-base'
        ? {
            id: resolvedBaseId,
            name: 'Qwen3-TTS 1.7B 보이스 클로닝',
            description: describeVoiceModelRole({ id: resolvedBaseId, name: 'Qwen3-TTS 1.7B 보이스 클로닝' }),
            roleTag: '기기 오프라인 목소리 복제',
            sizeHint: activeBase?.sizeHint || '약 2.7 GB',
            sizeBytes: activeBase?.sizeBytes || 0,
            installed: androidQwen3BaseInstalled || Boolean(activeBase?.installed),
            recommended: false,
            kind: 'qwen3_tts' as const,
            ttsProvider: 'ondevice_qwen3_tts_clone' as RonaVoiceTtsProvider,
          }
        : {
            id: resolvedBaseId,
            name: 'Qwen3-TTS 보이스 클로닝',
            description: describeVoiceModelRole({ id: resolvedBaseId, name: 'Qwen3-TTS 보이스 클로닝' }),
            roleTag: '기기 오프라인 목소리 복제',
            sizeHint: activeBase?.sizeHint || '약 2.0 GB',
            sizeBytes: activeBase?.sizeBytes || 0,
            installed: androidQwen3BaseInstalled || Boolean(activeBase?.installed),
            recommended: false,
            kind: 'qwen3_tts' as const,
            ttsProvider: 'ondevice_qwen3_tts_clone' as RonaVoiceTtsProvider,
          };
    const items: Array<{
      id: string;
      name: string;
      description: string;
      roleTag: string;
      sizeHint: string;
      sizeBytes: number;
      installed: boolean;
      recommended?: boolean;
      kind: 'qwen3_tts' | 'sherpa_asr';
      ttsProvider?: RonaVoiceTtsProvider;
    }> = [voxPrimaryItem, basePrimaryItem];
    if (base06Installed && base17Installed) {
      items.push({
        id: 'qwen3-tts-1.7b-base',
        name: 'Qwen3-TTS 1.7B 보이스 클로닝',
        description: '기기 고품질 목소리 복제',
        roleTag: '기기 고품질 목소리 복제',
        sizeHint: base17?.sizeHint || '약 2.7 GB',
        sizeBytes: base17?.sizeBytes || 0,
        installed: true,
        recommended: false,
        kind: 'qwen3_tts',
        ttsProvider: 'ondevice_qwen3_tts_clone',
      });
    }
    items.push({
      id: asrModel?.id || 'qwen3-asr-0.6b',
      name: 'Qwen3-ASR 0.6B 한국어 음성 인식',
      description: '내 말 받아쓰기',
      roleTag: '내 말 받아쓰기',
      sizeHint: asrModel?.sizeHint || '약 520 MB',
      sizeBytes: asrModel?.sizeBytes || 0,
      installed: Boolean(asrModel?.installed),
      recommended: false,
      kind: 'sherpa_asr',
    });
    return items;
  }, [androidQwen3Status, androidModels, androidVoxCpm2Installed, androidQwen3BaseInstalled]);

  const visibleMobileInstalledCount = mobileCoreModels.filter((m) => m.installed).length;
  const androidActiveDownload = androidQwen3Dl?.active
    ? {
        phase: androidQwen3Dl.phase || '모델 내려받는 중',
        percent: androidQwen3Dl.percent ?? 0,
      }
    : status?.androidDownload?.active
      ? {
          phase: status.androidDownload.phase || '모델 내려받는 중',
          percent: status.androidDownload.percent ?? 0,
        }
      : null;
  const pcInstallStatus = status?.pcInstallStatus || catalog?.pcInstallStatus || null;
  const isDesktopApp = Boolean(status?.isDesktopApp);
  const isNativeAndroid = Boolean(status?.isNativeAndroid);
  const isMobileApp = Boolean(isNativeAndroid && !isDesktopApp);
  isMobileAppRef.current = isMobileApp;
  const pcConnected = Boolean(
    status?.pcAllowed && (Boolean(status?.pcServerStatus) || Boolean(pcAudioRaw) || isDesktopApp)
  );
  const isPcDesktopMode = Boolean(isDesktopApp);
  const effectiveExecutionTarget: VoiceExecutionTarget = isDesktopApp
    ? 'pc'
    : isMobileApp
      ? preferredTarget === 'pc' && pcConnected
        ? 'pc'
        : 'phone'
      : pcConnected
        ? 'pc'
        : 'phone';
  const showMobileDeviceEnvCard = Boolean(isMobileApp && effectiveExecutionTarget === 'phone');

  const handleSelectExecutionTarget = async (target: VoiceExecutionTarget) => {
    if (target === 'pc' && !pcConnected) {
      showToast('연결된 PC가 없습니다. 설정에서 PC 서버를 연결한 뒤 선택해 주세요.', true);
      return;
    }
    setPreferredTarget(target);
    try {
      window.localStorage.setItem(EXECUTION_TARGET_STORAGE_KEY, target);
    } catch {
      /* ignore */
    }
    const isElevenLabsActive =
      routing.ttsProvider === 'elevenlabs_direct' || activeProfile.mode === 'elevenlabs_direct';
    if (isElevenLabsActive) {
      showToast(
        target === 'phone'
          ? '현재 일레븐랩스 외부 보이스를 사용 중입니다. 기본 생성 위치만 기기로 저장했습니다.'
          : '현재 일레븐랩스 외부 보이스를 사용 중입니다. 기본 생성 위치만 연결된 PC로 저장했습니다.'
      );
      return;
    }
    const usingBasicPreset =
      activeProfile.mode === 'preset_voice' || routing.ttsProvider === 'pc_supertonic3_ko';
    const nextProvider: RonaVoiceTtsProvider =
      target === 'phone'
        ? routing.ttsProvider === 'pc_voxcpm2_tts' ||
          (androidVoxCpm2Installed && !androidQwen3BaseInstalled)
          ? 'ondevice_voxcpm2_tts'
          : routing.ttsProvider === 'pc_zonos3_clone'
            ? 'ondevice_zonos3_clone'
            : 'ondevice_qwen3_tts_clone'
        : usingBasicPreset
          ? 'pc_supertonic3_ko'
          : routing.ttsProvider === 'ondevice_voxcpm2_tts' ||
              (pcVoxCpm2Installed && !pcQwenBaseInstalled)
            ? 'pc_voxcpm2_tts'
            : routing.ttsProvider === 'ondevice_zonos3_clone'
              ? 'pc_zonos3_clone'
              : 'pc_qwen3_tts_clone';
    await updateRoutingPatch({ ttsProvider: nextProvider });
    showToast(
      target === 'phone'
        ? '기기에서 목소리를 생성하도록 변경했습니다.'
        : '연결된 PC에서 목소리를 생성하도록 변경했습니다.'
    );
  };

  const { allBankVoices, localByPcId, pcIdSet } = useMemo(() => {
    const nextLocalByPcId = new Map<string, RonaVoiceBankEntry>();
    for (const lv of localVoices) {
      if (lv.pcVoiceId) nextLocalByPcId.set(lv.pcVoiceId, lv);
    }
    const nextPcIdSet = new Set<string>(pcVoices.map((pv) => pv.id));
    if (effectiveExecutionTarget === 'phone') {
      const pcById = new Map<string, RonaVoiceBankEntry>(pcVoices.map((pv) => [pv.id, pv]));
      const mergedLocals = localVoices.map((lv) => {
        const linkedPc = lv.pcVoiceId ? pcById.get(lv.pcVoiceId) : undefined;
        if (!linkedPc) return lv;
        return {
          ...lv,
          syncedToPc: true,
          promptText: lv.promptText || linkedPc.promptText,
          elevenLabsVoiceId: lv.elevenLabsVoiceId || linkedPc.elevenLabsVoiceId,
        };
      });
      const pcOnlyVoices = pcVoices.filter((pv) => !nextLocalByPcId.has(pv.id));
      return {
        allBankVoices: [...mergedLocals, ...pcOnlyVoices],
        localByPcId: nextLocalByPcId,
        pcIdSet: nextPcIdSet,
      };
    }
    const localOnlyVoices = localVoices.filter(
      (lv) => !lv.pcVoiceId || !nextPcIdSet.has(lv.pcVoiceId)
    );
    return {
      allBankVoices: [...pcVoices, ...localOnlyVoices],
      localByPcId: nextLocalByPcId,
      pcIdSet: nextPcIdSet,
    };
  }, [localVoices, pcVoices, effectiveExecutionTarget]);

  const activeVoiceSummary = useMemo(() => {
    const mode = activeProfile.mode;
    if (mode === 'custom_voice' || activeProfile.customVoiceSpeaker) {
      return activeProfile.customVoiceSpeaker
        ? `${activeProfile.customVoiceSpeaker} 커스텀 보이스`
        : activeProfile.sampleLabel || '커스텀 보이스';
    }
    if (mode === 'cloned_voice') {
      const matched = allBankVoices.find(
        (v) =>
          (v.source === 'local' &&
            (v.id === activeProfile.localVoiceBlobId ||
              (Boolean(v.pcVoiceId) && v.pcVoiceId === activeProfile.voiceBankId))) ||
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
      return effectiveExecutionTarget === 'pc'
        ? `기본 한국어 목소리 ${spk + 1}`
        : activeProfile.sampleLabel || '기본 한국어 목소리';
    }
    if (routing.ttsProvider === 'elevenlabs_direct') {
      return routing.elevenLabsVoiceName || '일레븐랩스 목소리';
    }
    if (routing.ttsProvider === 'pc_supertonic3_ko') {
      return `기본 한국어 목소리 ${(routing.supertonicSpeakerId ?? 0) + 1}`;
    }
    if (
      routing.ttsProvider === 'pc_voxcpm2_tts' ||
      routing.ttsProvider === 'ondevice_voxcpm2_tts' ||
      routing.ttsProvider === 'pc_qwen3_tts_clone' ||
      routing.ttsProvider === 'ondevice_qwen3_tts_clone' ||
      routing.ttsProvider === 'ondevice_zonos3_clone' ||
      routing.ttsProvider === 'pc_zonos3_clone'
    ) {
      return activeProfile.sampleLabel || allBankVoices[0]?.name || '내 목소리';
    }
    return activeProfile.sampleLabel || allBankVoices[0]?.name || '기본 한국어 목소리';
  }, [activeProfile, allBankVoices, elVoices, routing, effectiveExecutionTarget]);

  // Tuning parameters
  const effectiveSpeed =
    typeof activeProfile.speed === 'number' && Number.isFinite(activeProfile.speed)
      ? Math.max(0.5, Math.min(2.0, activeProfile.speed))
      : 1.0;
  const effectivePitch =
    typeof activeProfile.pitch === 'number' && Number.isFinite(activeProfile.pitch)
      ? Math.max(0.5, Math.min(1.5, activeProfile.pitch))
      : 1.0;
  const effectiveReadNarration =
    typeof activeProfile.readNarration === 'boolean'
      ? activeProfile.readNarration
      : routing.readNarrationByDefault;
  const effectiveQuoteFilter: RonaSpeechQuoteFilterChoice =
    activeProfile.quoteFilter && activeProfile.quoteFilter !== 'inherit'
      ? activeProfile.quoteFilter
      : routing.quoteFilter;
  const effectiveReadingScope = toReadingScopeValue(effectiveReadNarration, effectiveQuoteFilter);
  const effectiveAutoRead =
    typeof activeProfile.autoPlayReplies === 'boolean'
      ? activeProfile.autoPlayReplies
      : routing.autoPlayAssistantReplies;
  const activeElModelId = normalizeElevenLabsModel(activeProfile.elevenLabsModelId || routing.elevenLabsModelId);
  const activeElCaps = getElModelCaps(activeElModelId);
  const isUsingElevenLabs =
    mainTab === 'external' ||
    activeProfile.mode === 'elevenlabs_direct' ||
    routing.ttsProvider === 'elevenlabs_direct';
  const effectiveElStability =
    typeof routing.elevenLabsStability === 'number' && Number.isFinite(routing.elevenLabsStability)
      ? Math.max(0, Math.min(1, routing.elevenLabsStability))
      : 0.5;
  const effectiveElSimilarity =
    typeof routing.elevenLabsSimilarityBoost === 'number' && Number.isFinite(routing.elevenLabsSimilarityBoost)
      ? Math.max(0, Math.min(1, routing.elevenLabsSimilarityBoost))
      : 0.78;
  const effectiveElStyle =
    typeof routing.elevenLabsStyle === 'number' && Number.isFinite(routing.elevenLabsStyle)
      ? Math.max(0, Math.min(1, routing.elevenLabsStyle))
      : 0;
  const effectiveElAudioTags = routing.elevenLabsAudioTagsEnabled !== false;
  const elApiKeyDirty = elApiKey.trim() !== (routing.elevenLabsApiKey || '').trim();

  const handleCopyPath = async (id: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPathId(id);
      showToast('경로를 복사했습니다.');
      if (copyPathTimerRef.current !== null) {
        window.clearTimeout(copyPathTimerRef.current);
        copyPathTimerRef.current = null;
      }
      copyPathTimerRef.current = window.setTimeout(() => {
        copyPathTimerRef.current = null;
        setCopiedPathId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      showToast('경로 복사에 실패했습니다.', true);
    }
  };

  const handleOpenPcVoicesFolder = async () => {
    if (!window.rona?.voice?.openVoicesFolder) {
      showToast('현재 환경에서는 폴더 열기를 지원하지 않습니다.', true);
      return;
    }
    try {
      const res = await window.rona.voice.openVoicesFolder();
      if (!res.ok) throw new Error(res.error || '폴더를 열지 못했습니다.');
      if (res.folderPath) setPcBankFolderPath(res.folderPath);
      showToast('목소리 저장 폴더를 열었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '폴더 열기에 실패했습니다.', true);
    }
  };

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
      setStaged(conditioned);
      setStagedFileName(file.name);
      setStagedName(file.name.replace(/\.[^.]+$/, '') || '내 목소리');
      const initDur = Number(conditioned.originalDurationSec.toFixed(1));
      setTrimStartSec(0);
      setTrimEndSec(Math.min(15, Math.max(0.8, initDur)));
      showToast(`목소리 준비 완료 · ${conditioned.durationSec.toFixed(1)}초`);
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
      const origDur = staged ? Math.max(0.8, staged.originalDurationSec) : Math.max(0.8, trimEndSec);
      const minSpan = Math.min(1.0, origDur);
      const safeStart = Math.max(0, Math.min(Math.max(0, origDur - minSpan), trimStartSec));
      const safeEnd = Math.max(
        Math.min(origDur, safeStart + minSpan),
        Math.min(origDur, Math.min(safeStart + 15, trimEndSec))
      );
      const next = await conditionAudioArrayBuffer(raw.buffer, {
        fileName: raw.fileName,
        mimeType: raw.mimeType,
        trimStartSec: safeStart,
        trimEndSec: safeEnd,
      });
      setStaged(next);
      showToast(`구간 정리 완료 · ${next.durationSec.toFixed(1)}초`);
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
    const gen = audioPlaybackGenRef.current;
    const audio = new Audio(staged.blobUrl);
    previewAudioRef.current = audio;
    audio.onended = () => {
      if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
        previewAudioRef.current = null;
        setStagedPlaying(false);
      }
    };
    audio.onerror = () => {
      if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
        previewAudioRef.current = null;
        setStagedPlaying(false);
      }
    };
    setStagedPlaying(true);
    void audio.play().catch(() => {
      if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
        previewAudioRef.current = null;
        setStagedPlaying(false);
      }
    });
  };

  const handleRegisterStagedVoice = async () => {
    if (!staged || !window.rona?.voice) return;
    setRegisterBusy(true);
    try {
      const displayName = stagedName.trim() || '내 목소리';
      const usePc = effectiveExecutionTarget === 'pc';
      const importPayload: ExtendedImportVoicePayload = {
        name: displayName,
        wavBase64: staged.wavBase64,
        durationSec: staged.durationSec,
        sampleRate: staged.sampleRate,
        sourceFileName: stagedFileName || 'voice.wav',
        syncToPc: usePc,
        alreadyConditioned: true,
      };
      const res = await window.rona.voice.importVoice(importPayload);
      if (!res.ok) throw new Error(res.error || '목소리 저장에 실패했습니다.');
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: res.pcVoiceId || undefined,
          localVoiceBlobId: res.localId || undefined,
          customVoiceSpeaker: undefined,
          customVoiceInstruction: undefined,
          sampleLabel: res.entry?.name || displayName,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: resolvePreferredCloneTtsProvider(usePc),
        defaultClonedVoiceBankId: res.pcVoiceId || '',
        defaultClonedLocalVoiceBlobId: res.localId || '',
        defaultClonedVoiceName: res.entry?.name || displayName,
        defaultClonedPromptText: res.entry?.promptText || '',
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
      const matchedLocal = localVoices.find(
        (lv) => lv.id === entry.id || lv.pcVoiceId === entry.id
      );
      let resolvedLocalId = entry.source === 'local' ? entry.id : matchedLocal?.id;
      const resolvedPcId = entry.source === 'pc' ? entry.id : entry.pcVoiceId || undefined;
      const usePc = effectiveExecutionTarget === 'pc';

      if (!usePc && !resolvedLocalId && resolvedPcId) {
        if (!pcConnected) {
          showToast(
            '이 목소리는 PC에만 저장되어 있습니다. PC에 연결한 뒤 다시 선택하거나 기기에 음성 파일을 추가해 주세요.',
            true
          );
          return;
        }
        const fetched = await window.rona.voice
          .previewSpeak({ voiceBankId: resolvedPcId })
          .catch(() => null);
        const dataUrl = fetched?.audioDataUrl || '';
        const base64Idx = dataUrl.indexOf('base64,');
        if (base64Idx < 0) {
          showToast(
            'PC에서 목소리 사본을 가져오지 못했습니다. PC 연결 상태를 확인한 뒤 다시 시도해 주세요.',
            true
          );
          return;
        }
        const wavBase64 = dataUrl.slice(base64Idx + 7);
        const isWav = dataUrl.slice(0, base64Idx).toLowerCase().includes('audio/wav');
        const cachePayload: ExtendedImportVoicePayload = {
          name: entry.name,
          wavBase64,
          durationSec: entry.durationSec,
          sampleRate: entry.sampleRate || 24000,
          promptText: entry.promptText,
          sourceFileName: entry.sourceFileName || `${entry.name}.wav`,
          syncToPc: false,
          ...(isWav ? { alreadyConditioned: true } : {}),
        };
        const cached = await window.rona.voice.importVoice(cachePayload);
        if (!cached?.ok || !cached.localId) {
          throw new Error(cached?.error || '기기에 목소리 사본을 저장하지 못했습니다.');
        }
        resolvedLocalId = cached.localId;
        await refreshAll(true);
      }

      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: resolvedPcId,
          localVoiceBlobId: resolvedLocalId,
          customVoiceSpeaker: undefined,
          customVoiceInstruction: undefined,
          elevenLabsVoiceId: entry.elevenLabsVoiceId || undefined,
          sampleLabel: entry.name,
          promptText: entry.promptText,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: resolvePreferredCloneTtsProvider(usePc),
        defaultClonedVoiceBankId: resolvedPcId || '',
        defaultClonedLocalVoiceBlobId: resolvedLocalId || '',
        defaultClonedVoiceName: entry.name || '',
        defaultClonedPromptText: entry.promptText || '',
      });
      showToast(`"${entry.name}" 목소리를 사용하도록 설정했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '목소리 변경에 실패했습니다.', true);
    }
  };

  const handlePlayOriginalSample = async (entry: RonaVoiceBankEntry) => {
    if (playingOriginalId === entry.id) {
      stopOriginalAudio();
      return;
    }
    stopOriginalAudio();
    const gen = audioPlaybackGenRef.current;
    try {
      const matchedLocal = localVoices.find(
        (lv) => lv.id === entry.id || lv.pcVoiceId === entry.id
      );
      if (window.rona?.voice) {
        setPlayingOriginalId(entry.id);
        const res = await window.rona.voice.previewSpeak({
          localVoiceBlobId: entry.source === 'local' ? entry.id : matchedLocal?.id,
          voiceBankId: entry.source === 'pc' ? entry.id : entry.pcVoiceId || undefined,
        });
        if (audioPlaybackGenRef.current !== gen) return;
        if (res.audioDataUrl) {
          const audio = new Audio(res.audioDataUrl);
          previewAudioRef.current = audio;
          audio.onended = () => {
            if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
              previewAudioRef.current = null;
              setPlayingOriginalId(null);
            }
          };
          audio.onerror = () => {
            if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
              previewAudioRef.current = null;
              setPlayingOriginalId(null);
            }
          };
          await audio.play();
          return;
        }
      }
      if (audioPlaybackGenRef.current !== gen) return;
      if (entry.audioUrl) {
        const audio = new Audio(entry.audioUrl);
        previewAudioRef.current = audio;
        setPlayingOriginalId(entry.id);
        audio.onended = () => {
          if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
            previewAudioRef.current = null;
            setPlayingOriginalId(null);
          }
        };
        audio.onerror = () => {
          if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
            previewAudioRef.current = null;
            setPlayingOriginalId(null);
          }
        };
        await audio.play();
        return;
      }
      if (audioPlaybackGenRef.current === gen) {
        setPlayingOriginalId(null);
        showToast('원본 음성을 불러올 수 없습니다.', true);
      }
    } catch (err) {
      if (audioPlaybackGenRef.current === gen) {
        previewAudioRef.current = null;
        setPlayingOriginalId(null);
        showToast(err instanceof Error ? err.message : '원본 음성을 재생하지 못했습니다.', true);
      }
    }
  };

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
    const shouldAutoSyncVoiceProvider =
      routing.ttsProvider === 'auto_korean_best' ||
      (effectiveExecutionTarget === 'phone' &&
        routing.ttsProvider === 'ondevice_qwen3_tts_clone' &&
        !androidQwen3BaseInstalled &&
        androidVoxCpm2Installed) ||
      (effectiveExecutionTarget === 'pc' &&
        routing.ttsProvider === 'pc_qwen3_tts_clone' &&
        !pcQwenBaseInstalled &&
        pcVoxCpm2Installed);
    if (
      isMobileApp &&
      activeProfile.mode !== 'elevenlabs_direct' &&
      shouldAutoSyncVoiceProvider
    ) {
      const usingBasicPreset =
        routing.ttsProvider === 'auto_korean_best' && activeProfile.mode === 'preset_voice';
      const syncedProvider: RonaVoiceTtsProvider =
        effectiveExecutionTarget === 'phone'
          ? resolvePreferredCloneTtsProvider(false)
          : usingBasicPreset
            ? 'pc_supertonic3_ko'
            : resolvePreferredCloneTtsProvider(true);
      await updateRoutingPatch({ ttsProvider: syncedProvider });
    }
    cancelSynthRequestedRef.current = false;
    setSynthesizing(true);
    try {
      const latestChar = selectedCharacter
        ? latestCharactersRef.current.find((c) => c.id === selectedCharacter.id) || selectedCharacter
        : null;
      const latestProfile: RonaCharacterVoiceProfile = {
        ...(latestChar?.voiceProfile ?? activeProfile),
        speed: effectiveSpeed,
        pitch: effectivePitch,
      };
      const speakPayload: ExtendedPreviewSpeakPayload = {
        text: sampleText.trim() || DEFAULT_PREVIEW_SAMPLE,
        characterId: latestChar?.id,
        voiceProfile: latestChar ? latestProfile : undefined,
        itemId: `voice-studio-preview-${latestChar?.id || 'global'}`,
        emotionKey: testEmotionKey,
        emotionIntensity: testEmotionKey === 'neutral' ? 0.5 : 0.85,
        pitch: effectivePitch,
        preferDevice: effectiveExecutionTarget === 'phone',
      };
      const res = await window.rona.voice.previewSpeak(speakPayload);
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
    if (isPcDesktopMode && typeof window.rona?.voice?.openVoicesFolder === 'function') {
      await handleOpenPcVoicesFolder();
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
      if (
        res.pcVoiceId &&
        (routing.defaultClonedLocalVoiceBlobId === entry.id ||
          routing.defaultClonedVoiceBankId === entry.id)
      ) {
        await updateRoutingPatch({ defaultClonedVoiceBankId: res.pcVoiceId });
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

  const handleConfirmDeleteVoice = async () => {
    if (!deleteVoiceTarget || deletingVoice || !window.rona?.voice) return;
    const entry = deleteVoiceTarget;
    setDeletingVoice(true);
    try {
      const deleteTarget: 'pc' | 'local' | 'both' =
        entry.source === 'pc' || entry.syncedToPc || Boolean(entry.pcVoiceId)
          ? 'both'
          : entry.source;
      const res = await window.rona.voice.deleteVoice({ voiceId: entry.id, target: deleteTarget });
      if (!res || !res.ok) {
        throw new Error(
          res?.error ||
            (entry.source === 'pc'
              ? 'PC 서버에 연결되어 있지 않아 삭제할 수 없습니다.'
              : '삭제에 실패했습니다.')
        );
      }
      const matchedLocal = localVoices.find(
        (lv) => lv.id === entry.id || lv.pcVoiceId === entry.id
      );
      const deletedLocalId = entry.source === 'local' ? entry.id : matchedLocal?.id;
      const deletedPcId = entry.source === 'pc' ? entry.id : entry.pcVoiceId || undefined;
      const clearBoth = deleteTarget === 'both';

      setPcVoices((prev) =>
        prev.filter((v) => v.id !== entry.id && (!deletedPcId || v.id !== deletedPcId))
      );
      setLocalVoices((prev) =>
        prev.filter(
          (v) =>
            v.id !== entry.id &&
            v.pcVoiceId !== entry.id &&
            (!deletedLocalId || v.id !== deletedLocalId) &&
            (!deletedPcId || v.pcVoiceId !== deletedPcId)
        )
      );

      // Immediately synchronize ALL characters referencing the deleted voice
      const updatedCharsToPersist: Array<{ id: string; profile: RonaCharacterVoiceProfile }> = [];
      const nextCharacters = latestCharactersRef.current.map((ch) => {
        const p = ch.voiceProfile;
        if (!p) return ch;
        const matchesPc = Boolean(
          p.voiceBankId && (p.voiceBankId === entry.id || (deletedPcId && p.voiceBankId === deletedPcId))
        );
        const matchesLocal = Boolean(
          p.localVoiceBlobId &&
            (p.localVoiceBlobId === entry.id || (deletedLocalId && p.localVoiceBlobId === deletedLocalId))
        );
        if (!matchesPc && !matchesLocal) return ch;

        const nextProfile: RonaCharacterVoiceProfile = { ...p };
        if (clearBoth) {
          nextProfile.voiceBankId = undefined;
          nextProfile.localVoiceBlobId = undefined;
        } else if (matchesLocal) {
          nextProfile.localVoiceBlobId = undefined;
        }
        if (
          nextProfile.mode === 'cloned_voice' &&
          !nextProfile.voiceBankId &&
          !nextProfile.localVoiceBlobId
        ) {
          nextProfile.mode = 'inherit';
          nextProfile.sampleLabel = undefined;
          nextProfile.promptText = undefined;
        }
        updatedCharsToPersist.push({ id: ch.id, profile: nextProfile });
        return { ...ch, voiceProfile: nextProfile };
      });
      if (updatedCharsToPersist.length > 0) {
        latestCharactersRef.current = nextCharacters;
        setCharacters(nextCharacters);
        await Promise.all(
          updatedCharsToPersist.map(({ id, profile }) =>
            window.rona.voice.updateCharacterVoice(id, profile).catch(() => undefined)
          )
        );
      }

      const defaultMatchesPc = Boolean(
        routing.defaultClonedVoiceBankId &&
          (routing.defaultClonedVoiceBankId === entry.id ||
            (deletedPcId && routing.defaultClonedVoiceBankId === deletedPcId))
      );
      const defaultMatchesLocal = Boolean(
        routing.defaultClonedLocalVoiceBlobId &&
          (routing.defaultClonedLocalVoiceBlobId === entry.id ||
            (deletedLocalId && routing.defaultClonedLocalVoiceBlobId === deletedLocalId))
      );
      if (defaultMatchesPc || defaultMatchesLocal) {
        const nextDefaultPc = clearBoth || defaultMatchesPc ? '' : routing.defaultClonedVoiceBankId || '';
        const nextDefaultLocal =
          clearBoth || defaultMatchesLocal ? '' : routing.defaultClonedLocalVoiceBlobId || '';
        await updateRoutingPatch({
          defaultClonedVoiceBankId: nextDefaultPc,
          defaultClonedLocalVoiceBlobId: nextDefaultLocal,
          ...(!nextDefaultPc && !nextDefaultLocal
            ? { defaultClonedVoiceName: '', defaultClonedPromptText: '' }
            : {}),
        });
      }

      setDeleteVoiceTarget(null);
      await refreshAll(true);
      showToast(`"${entry.name}" 목소리를 삭제했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '삭제에 실패했습니다.', true);
    } finally {
      setDeletingVoice(false);
    }
  };

  const handleSaveElevenLabsApiKey = async () => {
    if (!window.rona?.voice) return;
    const trimmed = elApiKey.trim();
    setElApiKeySaving(true);
    try {
      await updateRoutingPatch({ elevenLabsApiKey: trimmed });
      lastSyncedElKeyRef.current = trimmed;
      showToast(
        trimmed ? '일레븐랩스 API 키를 저장했습니다.' : '저장된 일레븐랩스 API 키를 비웠습니다.'
      );
    } finally {
      setElApiKeySaving(false);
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
      showToast(`"${voice.name}" 목소리를 내 보이스 보관함에 저장했습니다.`);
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
          customVoiceSpeaker: undefined,
          customVoiceInstruction: undefined,
          elevenLabsVoiceId: voice.voiceId,
          elevenLabsModelId: modelId,
          sampleLabel: voice.name,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: 'elevenlabs_direct',
        elevenLabsApiKey: apiKey,
        elevenLabsVoiceId: voice.voiceId,
        elevenLabsVoiceName: voice.name,
        elevenLabsModelId: modelId,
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
    const gen = audioPlaybackGenRef.current;
    try {
      const audio = new Audio(voice.previewUrl);
      previewAudioRef.current = audio;
      setElPlayingVoiceId(voice.voiceId);
      audio.onended = () => {
        if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
          previewAudioRef.current = null;
          setElPlayingVoiceId(null);
        }
      };
      audio.onerror = () => {
        if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
          previewAudioRef.current = null;
          setElPlayingVoiceId(null);
        }
      };
      await audio.play();
    } catch {
      if (audioPlaybackGenRef.current === gen) {
        previewAudioRef.current = null;
        setElPlayingVoiceId(null);
      }
    }
  };

  const handleInstallAndroidQwen3 = async (modelId: string, displayName: string) => {
    if (!window.rona?.voice) return;
    setAndroidQwen3InstallingId(modelId);
    try {
      const res =
        typeof window.rona.voice.downloadAndroidQwen3Model === 'function'
          ? await window.rona.voice.downloadAndroidQwen3Model({ modelId })
          : await window.rona.voice.installModel({ target: 'android', modelId });
      if (!res.ok && res.error) {
        showToast(res.error, true);
      } else {
        const optimalPatch = buildOptimalVoiceRoutingPatchForModel('android', modelId);
        await updateRoutingPatch(optimalPatch);
        showToast(`${displayName} 설치 완료 · 기기에서 바로 사용할 수 있습니다`);
      }
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '모델 설치에 실패했습니다.', true);
    } finally {
      setAndroidQwen3InstallingId(null);
    }
  };

  const handleCancelAndroidInstall = async () => {
    if (!window.rona?.voice) return;
    await window.rona.voice.cancelInstall({ target: 'android' }).catch(() => undefined);
    setAndroidQwen3InstallingId(null);
    setAndroidInstallingId(null);
    await refreshAll(true);
    showToast('모델 다운로드를 취소했습니다.');
  };

  const handleInstallPcArtifact = async (artifactId: string, label?: string) => {
    if (!window.rona?.voice || !artifactId) return;
    setPcInstallingId(artifactId);
    pendingPcInstallRef.current = { id: artifactId, name: label || artifactId };
    try {
      const idsToInstall = [artifactId];
      if (
        artifactId === 'tts-voxcpm2-q8' ||
        artifactId === 'tts-qwen3-1.7b-base' ||
        artifactId === 'tts-qwen3-1.7b-voicedesign' ||
        artifactId === 'tts-qwen3-1.7b-customvoice'
      ) {
        const rtInstalled = mergedPcModels.some((m) => m.id === 'runtime-audiocpp' && m.installed);
        if (!rtInstalled) idsToInstall.unshift('runtime-audiocpp');
      } else if (artifactId === 'stt-qwen3-asr-0.6b') {
        const rtInstalled = mergedPcModels.some((m) => m.id === 'runtime-sherpa-onnx' && m.installed);
        if (!rtInstalled) idsToInstall.unshift('runtime-sherpa-onnx');
      }
      const res = await window.rona.voice.installModel({ target: 'pc', ids: idsToInstall });
      if (!res.ok && res.error) {
        pendingPcInstallRef.current = null;
        showToast(res.error, true);
        setPcInstallingId(null);
      } else {
        showToast(`${label || 'PC 음성 모델'} 다운로드를 시작했습니다. 완료 시 최적 설정이 자동 적용됩니다.`);
      }
      await refreshAll(true);
    } catch (err) {
      pendingPcInstallRef.current = null;
      setPcInstallingId(null);
      showToast(err instanceof Error ? err.message : 'PC 모델 설치에 실패했습니다.', true);
    }
  };

  const handleCancelPcInstall = async () => {
    if (!window.rona?.voice) return;
    pendingPcInstallRef.current = null;
    await window.rona.voice.cancelInstall({ target: 'pc' }).catch(() => undefined);
    setPcInstallingId(null);
    await refreshAll(true);
    showToast('PC 모델 설치를 취소했습니다.');
  };

  const handleInstallAndroidBasic = async (modelId: string, modelName?: string) => {
    if (!window.rona?.voice) return;
    setAndroidInstallingId(modelId);
    try {
      const res = await window.rona.voice.installModel({ target: 'android', modelId });
      if (!res.ok && res.error) {
        showToast(res.error, true);
      } else {
        const displayName =
          modelName || androidModels.find((m) => m.id === modelId)?.name || modelId;
        const optimalPatch = buildOptimalVoiceRoutingPatchForModel('android', modelId);
        await updateRoutingPatch(optimalPatch);
        showToast(`${displayName} 설치 완료 · 최적 설정이 자동 적용되었습니다`);
      }
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '모델 설치에 실패했습니다.', true);
    } finally {
      setAndroidInstallingId(null);
    }
  };

  const handleConfirmDeleteVoiceModel = async () => {
    if (!deleteVoiceModelTarget || deletingVoiceModel) return;
    if (!window.rona?.voice?.deleteModel) {
      showToast('현재 앱 버전에서 음성 모델 삭제를 지원하지 않습니다.', true);
      setDeleteVoiceModelTarget(null);
      return;
    }
    setDeletingVoiceModel(true);
    try {
      const res = await window.rona.voice.deleteModel({
        target: deleteVoiceModelTarget.target,
        modelId: deleteVoiceModelTarget.id,
      });
      if (!res?.ok) {
        throw new Error(res?.error || '음성 모델 삭제에 실패했습니다.');
      }
      const freedText =
        typeof res.freedBytes === 'number' && res.freedBytes > 0
          ? ` · ${formatBytesHuman(res.freedBytes)} 확보`
          : '';
      showToast(`${deleteVoiceModelTarget.name} 음성 모델을 삭제했습니다${freedText}`);
      setDeleteVoiceModelTarget(null);
      await refreshAll(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '음성 모델 삭제에 실패했습니다.', true);
    } finally {
      setDeletingVoiceModel(false);
    }
  };

  const handleResetTuning = async () => {
    if (selectedCharacter) {
      await updateSelectedCharacterProfile({
        speed: 1.0,
        pitch: 1.0,
        readNarration: false,
        quoteFilter: 'none',
      });
    }
    await updateRoutingPatch({
      readNarrationByDefault: false,
      quoteFilter: 'none',
      supertonicSteps: 6,
    });
    showToast('음성 세부 조정을 기본값으로 되돌렸습니다.');
  };

  const filteredElVoices = useMemo(() => {
    const q = elSearchQuery.trim().toLowerCase();
    return elVoices.filter((v) => {
      if (elFilterTab === 'custom' && !v.isCustom) return false;
      if (!q) return true;
      return v.name.toLowerCase().includes(q) || (v.description || '').toLowerCase().includes(q);
    });
  }, [elVoices, elFilterTab, elSearchQuery]);

  const createUsesPc = effectiveExecutionTarget === 'pc';
  const voiceDesignUsesVoxCpm2 = createUsesPc
    ? Boolean(pcVoxCpm2Installed && (routing.ttsProvider === 'pc_voxcpm2_tts' || !pcVoiceDesignInstalled))
    : Boolean(
        androidVoxCpm2Installed &&
          (routing.ttsProvider === 'ondevice_voxcpm2_tts' || !androidQwen3VoiceDesignInstalled)
      );
  const voiceDesignReadyNow = createUsesPc
    ? pcVoiceDesignInstalled || pcVoxCpm2Installed
    : androidQwen3VoiceDesignInstalled || androidVoxCpm2Installed;
  const customVoiceReadyNow = createUsesPc
    ? pcCustomVoiceInstalled
    : androidQwen3CustomVoiceInstalled;

  const handleCancelVoiceDesign = async () => {
    designGenRef.current += 1;
    setDesignBusy(false);
    stopOriginalAudio();
    await window.rona?.voice?.stopSpeak?.().catch(() => undefined);
    showToast('보이스 디자인 생성을 취소했습니다.');
  };

  const handleGenerateVoiceDesign = async () => {
    if (!window.rona?.voice?.designVoice) {
      showToast('현재 환경에서는 보이스 디자인을 사용할 수 없습니다.', true);
      return;
    }
    if (!createUsesPc && !isNativeAndroid) {
      showToast('PC 서버를 연결하거나 모바일 앱에서 실행해 주세요.', true);
      return;
    }
    if (!voiceDesignReadyNow) {
      showToast('보이스 디자인 모델을 먼저 설치해 주세요.', true);
      return;
    }
    const desc = designDescription.trim();
    const text = designSampleText.trim();
    if (!desc) {
      showToast('목소리 묘사를 입력해 주세요.', true);
      return;
    }
    if (!text) {
      showToast('생성할 샘플 대사를 입력해 주세요.', true);
      return;
    }
    stopOriginalAudio();
    const gen = ++designGenRef.current;
    setDesignBusy(true);
    try {
      const payload: ExtendedDesignVoicePayload = {
        description: desc,
        text,
        speed: designSpeed,
        pitch: effectivePitch,
        language: 'ko',
        preferDevice: effectiveExecutionTarget === 'phone',
        ...(voiceDesignUsesVoxCpm2
          ? createUsesPc
            ? { provider: 'voxcpm2_tts' }
            : { modelId: 'voxcpm2-q8' }
          : {}),
      };
      const res = await window.rona.voice.designVoice(payload);
      if (designGenRef.current !== gen) return;
      if (!res?.ok || !res.audioBase64) {
        throw new Error(res?.error || '목소리 샘플 생성에 실패했습니다.');
      }
      revokeTrackedAudioUrl(designAudioUrlRef.current);
      designAudioUrlRef.current = null;
      setDesignResult({
        audioBase64: res.audioBase64,
        mimeType: res.mimeType || 'audio/wav',
        durationSec: typeof res.durationSec === 'number' ? res.durationSec : 0,
        promptText: text,
      });
      if (!designSaveName.trim()) {
        setDesignSaveName(selectedCharacter ? `${selectedCharacter.name} 보이스` : '새 디자인 보이스');
      }
      showToast('목소리 샘플을 생성했습니다. 미리듣기 후 보관함에 저장해 보세요.');
    } catch (err) {
      if (designGenRef.current === gen) {
        showToast(err instanceof Error ? err.message : '목소리 샘플 생성에 실패했습니다.', true);
      }
    } finally {
      if (designGenRef.current === gen) {
        setDesignBusy(false);
      }
    }
  };

  const handleToggleDesignPlayback = async () => {
    if (!designResult?.audioBase64) return;
    if (designPlaying) {
      stopOriginalAudio();
      return;
    }
    stopOriginalAudio();
    const gen = audioPlaybackGenRef.current;
    try {
      if (!designAudioUrlRef.current) {
        designAudioUrlRef.current = createTrackedAudioUrl(
          designResult.audioBase64,
          designResult.mimeType || 'audio/wav'
        );
      }
      const audio = new Audio(designAudioUrlRef.current);
      previewAudioRef.current = audio;
      setDesignPlaying(true);
      audio.onended = () => {
        if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
          previewAudioRef.current = null;
          setDesignPlaying(false);
        }
      };
      audio.onerror = () => {
        if (previewAudioRef.current === audio && audioPlaybackGenRef.current === gen) {
          previewAudioRef.current = null;
          setDesignPlaying(false);
        }
      };
      await audio.play();
    } catch {
      if (audioPlaybackGenRef.current === gen) {
        previewAudioRef.current = null;
        setDesignPlaying(false);
        showToast('생성된 샘플을 재생하지 못했습니다.', true);
      }
    }
  };

  const handleSaveDesignToBank = async () => {
    if (!designResult?.audioBase64 || !window.rona?.voice) {
      showToast('먼저 목소리 샘플을 생성해 주세요.', true);
      return;
    }
    const saveName = designSaveName.trim() || (selectedCharacter ? `${selectedCharacter.name} 보이스` : '새 디자인 보이스');
    const usePc = effectiveExecutionTarget === 'pc';
    setDesignSaving(true);
    try {
      const res = await window.rona.voice.importVoice({
        name: saveName,
        wavBase64: designResult.audioBase64,
        durationSec: designResult.durationSec || undefined,
        sampleRate: 24000,
        promptText: designResult.promptText,
        sourceFileName: `${saveName.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_')}.wav`,
        syncToPc: usePc,
      });
      if (!res?.ok) {
        throw new Error(res?.error || '보관함 저장에 실패했습니다.');
      }
      if (selectedCharacter) {
        await updateSelectedCharacterProfile({
          mode: 'cloned_voice',
          voiceBankId: res.pcVoiceId || undefined,
          localVoiceBlobId: res.localId || undefined,
          customVoiceSpeaker: undefined,
          customVoiceInstruction: undefined,
          promptText: designResult.promptText,
          sampleLabel: res.entry?.name || saveName,
        });
      }
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: resolvePreferredCloneTtsProvider(usePc),
        defaultClonedVoiceBankId: res.pcVoiceId || '',
        defaultClonedLocalVoiceBlobId: res.localId || '',
        defaultClonedVoiceName: res.entry?.name || saveName,
        defaultClonedPromptText: designResult.promptText || res.entry?.promptText || '',
      });
      await refreshAll(true);
      showToast(`"${saveName}" 목소리를 보관함에 저장하고 바로 연결했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '보관함 저장에 실패했습니다.', true);
    } finally {
      setDesignSaving(false);
    }
  };

  const handleCancelCustomVoicePreview = async () => {
    customGenRef.current += 1;
    setCustomPreviewBusy(false);
    stopOriginalAudio();
    await window.rona?.voice?.stopSpeak?.().catch(() => undefined);
    showToast('커스텀 보이스 합성을 취소했습니다.');
  };

  const handlePreviewCustomVoice = async () => {
    if (customPlaying) {
      stopOriginalAudio();
      return;
    }
    if (!window.rona?.voice?.synthesizeCustomVoice) {
      showToast('현재 환경에서는 커스텀 보이스 미리듣기를 사용할 수 없습니다.', true);
      return;
    }
    if (!createUsesPc && !isNativeAndroid) {
      showToast('PC 서버를 연결하거나 모바일 앱에서 실행해 주세요.', true);
      return;
    }
    if (!customVoiceReadyNow) {
      showToast('커스텀 보이스 모델을 먼저 설치해 주세요.', true);
      return;
    }
    const text = customPreviewText.trim();
    if (!text) {
      showToast('미리듣기 대사를 입력해 주세요.', true);
      return;
    }
    stopOriginalAudio();
    const synthGen = ++customGenRef.current;
    const playGen = audioPlaybackGenRef.current;
    setCustomPreviewBusy(true);
    try {
      const payload: ExtendedCustomVoicePayload = {
        speaker: customSpeakerId,
        instruction: customInstruction.trim() || undefined,
        text,
        speed: effectiveSpeed,
        pitch: effectivePitch,
        language: 'ko',
        preferDevice: effectiveExecutionTarget === 'phone',
      };
      const res = await window.rona.voice.synthesizeCustomVoice(payload);
      if (customGenRef.current !== synthGen || audioPlaybackGenRef.current !== playGen) return;
      if (!res?.ok || !res.audioBase64) {
        throw new Error(res?.error || '커스텀 보이스 합성에 실패했습니다.');
      }
      revokeTrackedAudioUrl(customAudioUrlRef.current);
      customAudioUrlRef.current = createTrackedAudioUrl(
        res.audioBase64,
        res.mimeType || 'audio/wav'
      );
      const audio = new Audio(customAudioUrlRef.current);
      previewAudioRef.current = audio;
      setCustomPlaying(true);
      audio.onended = () => {
        if (previewAudioRef.current === audio && audioPlaybackGenRef.current === playGen) {
          previewAudioRef.current = null;
          setCustomPlaying(false);
        }
      };
      audio.onerror = () => {
        if (previewAudioRef.current === audio && audioPlaybackGenRef.current === playGen) {
          previewAudioRef.current = null;
          setCustomPlaying(false);
        }
      };
      await audio.play();
    } catch (err) {
      if (customGenRef.current === synthGen && audioPlaybackGenRef.current === playGen) {
        previewAudioRef.current = null;
        setCustomPlaying(false);
        showToast(err instanceof Error ? err.message : '커스텀 보이스 미리듣기에 실패했습니다.', true);
      }
    } finally {
      if (customGenRef.current === synthGen) {
        setCustomPreviewBusy(false);
      }
    }
  };

  const handleApplyCustomVoiceToCharacter = async () => {
    if (!window.rona?.voice) return;
    if (!selectedCharacter) {
      showToast('먼저 적용할 캐릭터를 선택해 주세요.', true);
      return;
    }
    const usePc = effectiveExecutionTarget === 'pc';
    setCustomApplying(true);
    try {
      const cleanInst = customInstruction.trim();
      await updateSelectedCharacterProfile({
        mode: 'custom_voice',
        customVoiceSpeaker: customSpeakerId,
        customVoiceInstruction: cleanInst || undefined,
        sampleLabel: `${customSpeakerId} 커스텀 보이스`,
      });
      await updateRoutingPatch({
        enabled: true,
        ttsProvider: resolvePreferredCloneTtsProvider(usePc),
      });
      showToast(`${selectedCharacter.name} 캐릭터에 ${customSpeakerId} 커스텀 보이스를 적용했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '캐릭터 적용에 실패했습니다.', true);
    } finally {
      setCustomApplying(false);
    }
  };

  // ==================== REUSABLE SUB-SECTIONS ====================

  const renderElevenLabsSection = (desktopEmbedded: boolean) => (
    <section
      data-testid="voice-studio-elevenlabs-panel"
      aria-label="외부 보이스 연동"
      className="kora-surface rounded-2xl overflow-hidden divide-y divide-[var(--kora-border)]"
    >
      <div className="px-4 py-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[13.5px] font-bold text-[var(--kora-text)] truncate">
            외부 보이스 연동 · 일레븐랩스
          </h2>
          <p className="text-[12px] text-[var(--kora-text-muted)] truncate mt-0.5">
            보유 목소리를 바로 사용하거나 내 보이스 보관함에 샘플로 저장합니다
          </p>
        </div>
        {elVoices.length > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[12px] font-semibold tabular-nums shrink-0">
            {elVoices.length}개
          </span>
        )}
      </div>

      <div className="p-3.5 space-y-2.5">
        <div className="flex flex-wrap sm:flex-nowrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <input
              type={elApiKeyVisible ? 'text' : 'password'}
              value={elApiKey}
              onChange={(e) => setElApiKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' && elApiKey.trim()) {
                  void loadElevenLabsVoices({ forceRefresh: true });
                }
              }}
              placeholder="일레븐랩스 API 키 입력"
              className="kora-input w-full min-h-[44px] pl-3.5 pr-12 py-2.5 rounded-xl text-[13px]"
            />
            <button
              type="button"
              onClick={() => setElApiKeyVisible((v) => !v)}
              aria-label={elApiKeyVisible ? 'API 키 숨기기' : 'API 키 보기'}
              aria-pressed={elApiKeyVisible}
              className="touch-target absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-xl text-[var(--kora-text-muted)] hover:text-[var(--kora-text)]"
            >
              {elApiKeyVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              disabled={elApiKeySaving || !elApiKeyDirty}
              onClick={() => void handleSaveElevenLabsApiKey()}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl kora-btn-tonal text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              {elApiKeySaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>키 저장</span>
            </button>
            <button
              type="button"
              disabled={elVoicesLoading}
              onClick={() => void loadElevenLabsVoices({ forceRefresh: true })}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl kora-btn-primary text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              {elVoicesLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>불러오기</span>
            </button>
          </div>
        </div>
        {elApiKeyDirty && elApiKey.trim().length > 0 && (
          <p className="text-[12px] text-[var(--kora-accent-text)]">
            입력한 API 키가 아직 저장되지 않았습니다. 키 저장 또는 불러오기를 눌러 반영해 주세요.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="일레븐랩스 합성 모델"
            value={activeElModelId}
            onChange={(e) => {
              const nextModel = normalizeElevenLabsModel(e.target.value);
              void updateRoutingPatch({ elevenLabsModelId: nextModel });
              if (selectedCharacter && activeProfile.mode === 'elevenlabs_direct') {
                void updateSelectedCharacterProfile({ elevenLabsModelId: nextModel });
              }
            }}
            className="kora-input min-h-[44px] px-3 py-2.5 rounded-xl text-[13px] font-medium flex-1 min-w-[180px]"
          >
            {elModels.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {elVoices.length > 0 && (
            <div className="grid grid-cols-2 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setElFilterTab('custom')}
                className={`min-h-[42px] px-3 rounded-xl text-[13px] font-medium whitespace-nowrap ${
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
                className={`min-h-[42px] px-3 rounded-xl text-[13px] font-medium whitespace-nowrap ${
                  elFilterTab === 'all'
                    ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] font-semibold'
                    : 'bg-[var(--kora-surface-2)] text-[var(--kora-text-secondary)]'
                }`}
              >
                전체
              </button>
            </div>
          )}
        </div>

        {/* ElevenLabs Model-Aware Parameters & Audio Tags */}
        <div className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-2)]/50 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--kora-text)]">
              모델 세부 설정
            </span>
            <span className="text-[12px] text-[var(--kora-text-muted)] whitespace-nowrap">
              {activeElCaps.mode === 'v4'
                ? 'v4 규격 · 안정성 · 유사도'
                : activeElCaps.mode === 'v3'
                  ? 'v3 규격 · 3단계 안정성'
                  : 'v2 규격'}
            </span>
          </div>

          {activeElCaps.supportsStability && (
            activeElCaps.mode === 'v3' ? (
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { val: 0, label: '창의적 · 0%' },
                    { val: 0.5, label: '균형 · 50%' },
                    { val: 1, label: '안정 · 100%' },
                  ] as const
                ).map((step) => {
                  const selected = Math.abs(effectiveElStability - step.val) < 0.25;
                  return (
                    <button
                      key={step.val}
                      type="button"
                      onClick={() => void updateRoutingPatch({ elevenLabsStability: step.val })}
                      className={`min-h-[42px] px-2 rounded-xl text-[12px] font-semibold whitespace-nowrap ${
                        selected
                          ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                          : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                      }`}
                    >
                      {step.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <label className="space-y-1 block">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--kora-text)]">안정성</span>
                  <span className="font-mono font-semibold text-[var(--kora-accent-text)] tabular-nums">
                    {Math.round(effectiveElStability * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="일레븐랩스 안정성"
                  min={0}
                  max={1}
                  step={0.05}
                  value={effectiveElStability}
                  onChange={(e) =>
                    scheduleDebouncedRoutingPatch({ elevenLabsStability: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </label>
            )
          )}

          {activeElCaps.supportsSimilarity && (
            <label className="space-y-1 block">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--kora-text)]">목소리 유사도</span>
                <span className="font-mono font-semibold text-[var(--kora-accent-text)] tabular-nums">
                  {Math.round(effectiveElSimilarity * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="일레븐랩스 목소리 유사도"
                min={0}
                max={1}
                step={0.05}
                value={effectiveElSimilarity}
                onChange={(e) =>
                  scheduleDebouncedRoutingPatch({ elevenLabsSimilarityBoost: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>
          )}

          {activeElCaps.supportsStyle && (
            <label className="space-y-1 block">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--kora-text)]">스타일 강조</span>
                <span className="font-mono font-semibold text-[var(--kora-accent-text)] tabular-nums">
                  {Math.round(effectiveElStyle * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="일레븐랩스 스타일 강조"
                min={0}
                max={1}
                step={0.05}
                value={effectiveElStyle}
                onChange={(e) =>
                  scheduleDebouncedRoutingPatch({ elevenLabsStyle: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>
          )}

          {activeElCaps.supportsAudioTags && (
            <div className="pt-1.5 border-t border-[var(--kora-border)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--kora-text)]">
                  감정 오디오 태그 연동
                </p>
                <p className="text-[12px] text-[var(--kora-text-muted)]">
                  감정에 맞춰 [whispers] · [laughs] 등 연출 태그 자동 반영
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={effectiveElAudioTags}
                onClick={() =>
                  void updateRoutingPatch({ elevenLabsAudioTagsEnabled: !effectiveElAudioTags })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-[var(--kora-border-strong)] transition-colors ${
                  effectiveElAudioTags ? 'bg-[var(--kora-accent)]' : 'bg-[var(--kora-surface-3)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full shadow-sm transition-transform ${
                    effectiveElAudioTags
                      ? 'translate-x-[21px] bg-[var(--kora-accent-ink)]'
                      : 'translate-x-[2px] bg-[var(--kora-surface-modal)] dark:bg-[var(--kora-text)]'
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {elVoices.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--kora-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={elSearchQuery}
              onChange={(e) => setElSearchQuery(e.target.value)}
              placeholder="일레븐랩스 목소리 검색"
              className="kora-input w-full min-h-[44px] pl-9 pr-3 rounded-xl text-[13px]"
            />
          </div>
        )}
      </div>

      <div
        className={`divide-y divide-[var(--kora-border)] ${
          desktopEmbedded ? 'max-h-[340px] overflow-y-auto' : ''
        }`}
      >
        {filteredElVoices.length === 0 ? (
          <div className="p-5 text-center text-[13px] text-[var(--kora-text-muted)]">
            {elVoicesLoading
              ? '목소리 목록을 불러오는 중...'
              : '위에서 API 키를 입력하고 불러오기를 눌러 주세요.'}
          </div>
        ) : (
          <>
            {filteredElVoices.slice(0, 60).map((voice) => {
              const isUsed =
                activeProfile.mode === 'elevenlabs_direct' &&
                activeProfile.elevenLabsVoiceId === voice.voiceId;
              const saving = elSavingVoiceId === voice.voiceId;
              const playing = elPlayingVoiceId === voice.voiceId;

              return (
                <div key={voice.voiceId} className="p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13px] font-semibold text-[var(--kora-text)] truncate">
                          {voice.name}
                        </span>
                        {isUsed && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[12px] font-semibold shrink-0 whitespace-nowrap">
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
                        className="min-w-[42px] min-h-[42px] rounded-xl kora-btn-glass flex items-center justify-center text-[var(--kora-text-secondary)] shrink-0"
                      >
                        {playing ? (
                          <Square className="w-3.5 h-3.5 fill-current text-[var(--kora-danger)]" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveElevenLabsToMyVoices(voice)}
                      className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{saving ? '저장 중...' : '샘플 저장'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUseElevenLabsNow(voice)}
                      className={`min-h-[42px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        isUsed
                          ? 'border border-[var(--kora-accent)]/45 bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                          : 'kora-btn-primary'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isUsed ? '사용 중' : '바로 쓰기'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredElVoices.length > 60 && (
              <div className="px-4 py-3 text-center text-[12px] text-[var(--kora-text-muted)] bg-[var(--kora-surface-2)]/50 tabular-nums">
                전체 {filteredElVoices.length}개 중 상위 60개만 표시됩니다. 위 검색창에서 이름으로 원하는 목소리를 찾아 주세요.
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );

  const selectedCustomSpeaker =
    QWEN3_CUSTOM_SPEAKERS.find((s) => s.id === customSpeakerId) || QWEN3_CUSTOM_SPEAKERS[0];
  const visiblePcInstalledCount = visiblePcModels.filter((m) => m.installed).length;
  const visiblePcTotalCount = visiblePcModels.length > 0 ? visiblePcModels.length : 4;
  const headerSubtitle =
    effectiveExecutionTarget === 'phone'
      ? androidVoxCpm2Installed && routing.ttsProvider === 'ondevice_voxcpm2_tts'
        ? '기기 온디바이스 VoxCPM2 준비됨 · 48kHz 오프라인 음성 사용 가능'
        : androidVoxCpm2Installed || androidQwen3BaseInstalled
          ? '기기 온디바이스 음성 엔진 준비됨 · 오프라인 음성 사용 가능'
          : '기기에서 목소리 생성 선택됨 · 온디바이스 모델 설치 가능'
      : pcConnected
        ? pcVoxCpm2Installed && routing.ttsProvider === 'pc_voxcpm2_tts'
          ? 'PC VoxCPM2 연결됨 · 48kHz 자연 음성 준비됨'
          : pcVoxCpm2Installed || pcQwenBaseInstalled
            ? 'PC 음성 엔진 연결됨 · 오프라인 음성 준비됨'
            : 'PC 음성 서버 연결됨 · 핵심 모델 설치 가능'
        : '보이스 보관함과 음성 모델을 한 화면에서 관리합니다';

  const activeCreateTarget: 'pc' | 'android' = createUsesPc ? 'pc' : 'android';
  const activeCreateModelId =
    activeCreateTarget === 'pc'
      ? createMode === 'design'
        ? 'tts-voxcpm2-q8'
        : 'tts-qwen3-1.7b-customvoice'
      : createMode === 'design'
        ? 'voxcpm2-q8'
        : 'qwen3-tts-1.7b-customvoice';
  const activeCreateModelName =
    createMode === 'design' ? 'VoxCPM2 한국어 자연 음성' : 'Qwen3-TTS 1.7B 커스텀 보이스';
  const activeCreateModelReady =
    createMode === 'design' ? voiceDesignReadyNow : customVoiceReadyNow;
  const activeCreateModelBadge =
    activeCreateTarget === 'pc'
      ? createMode === 'design'
        ? voiceDesignUsesVoxCpm2
          ? 'PC VoxCPM2 보이스 디자인 준비됨'
          : activeCreateModelReady
            ? 'PC 1.7B-VoiceDesign 준비됨'
            : 'PC 보이스 디자인 모델 미설치'
        : activeCreateModelReady
          ? 'PC 1.7B-CustomVoice 준비됨'
          : 'PC 1.7B-CustomVoice 미설치'
      : createMode === 'design'
        ? voiceDesignUsesVoxCpm2
          ? '기기 VoxCPM2 보이스 디자인 준비됨'
          : activeCreateModelReady
            ? '기기 VoiceDesign 준비됨'
            : '기기 보이스 디자인 모델 미설치'
        : activeCreateModelReady
          ? '기기 CustomVoice 준비됨'
          : '기기 CustomVoice 미설치';
  const activeCreateModelInstalling =
    activeCreateTarget === 'pc'
      ? pcInstallingId === activeCreateModelId ||
        Boolean(
          pcInstallStatus?.running &&
            (pcInstallStatus.artifactId === activeCreateModelId ||
              pcInstallStatus.artifactId === 'runtime-audiocpp')
        )
      : androidQwen3InstallingId === activeCreateModelId ||
        Boolean(androidQwen3Dl?.active && androidQwen3Dl.modelId === activeCreateModelId);
  const canInstallActiveCreateModel =
    activeCreateTarget === 'pc' ? Boolean(status?.pcAllowed) : isNativeAndroid;
  const activeCreateDownloadProgress =
    activeCreateTarget === 'pc'
      ? pcInstallStatus?.running
        ? {
            label:
              pcInstallStatus.message ||
              `${pcInstallStatus.artifactName || activeCreateModelName} 설치 중`,
            percent: Math.round(pcInstallStatus.percent || 0),
            onCancel: () => void handleCancelPcInstall(),
          }
        : null
      : androidQwen3Dl?.active
        ? {
            label: androidQwen3Dl.phase || `${activeCreateModelName} 내려받는 중`,
            percent: Math.round(androidQwen3Dl.percent || 0),
            onCancel: () => void handleCancelAndroidInstall(),
          }
        : null;

  const renderLivePreviewPanel = () => (
    <section
      data-testid="voice-studio-preview-panel"
      aria-label="실시간 발음 테스트"
      className="kora-glass-card rounded-2xl divide-y divide-[var(--kora-border)] overflow-hidden flex flex-col justify-between"
    >
      <div className="divide-y divide-[var(--kora-border)]">
        {/* Emotion Test Selection Chips */}
        {(() => {
          const visibleChips = VOICE_EMOTION_TEST_CHIPS.filter(
            (c) => !c.sensitive || Boolean(status?.showSensitiveContent)
          );
          const activeChip =
            visibleChips.find((c) => c.key === testEmotionKey) || visibleChips[0];
          return (
            <div
              data-testid="voice-studio-emotion-chips"
              className="px-4 py-3 space-y-2 bg-black/[0.015] dark:bg-white/[0.015]"
            >
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-[var(--kora-text-secondary)]">
                  감정 표현 테스트
                </span>
                <span className="text-[12px] text-[var(--kora-text-muted)] truncate">
                  {activeChip.hint}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visibleChips.map((chip) => {
                  const selected = chip.key === activeChip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      data-testid={`voice-emotion-chip-${chip.key}`}
                      aria-pressed={selected}
                      onClick={() => setTestEmotionKey(chip.key)}
                      className={`min-h-[42px] px-3 rounded-xl text-[12px] font-semibold border transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                          : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Active Voice & Play/Cancel Header */}
        <div className="px-4 py-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-semibold text-[var(--kora-text-muted)]">
                {selectedCharacter ? `${selectedCharacter.name} · 사용 중` : '사용 중'}
              </span>
              {status?.ttsState?.engineLabel && (
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-[var(--kora-surface-2)] text-[12px] font-medium text-[var(--kora-text-muted)] truncate max-w-[180px]">
                  {status.ttsState.engineLabel}
                </span>
              )}
            </div>
            <p className="text-[14px] font-bold text-[var(--kora-text)] truncate mt-0.5">
              {activeVoiceSummary}
            </p>
          </div>

          {synthesizing ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[12px] font-medium text-[var(--kora-accent-text)] inline-flex items-center gap-1 whitespace-nowrap">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="hidden sm:inline">생성 중</span>
              </span>
              <button
                type="button"
                onClick={() => void handleSpeakSentence()}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] text-[13px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>취소</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSpeakSentence()}
              className="min-h-[42px] px-3.5 rounded-xl kora-btn-primary text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>문장 읽어보기</span>
            </button>
          )}
        </div>

        {/* Waveform & Playback Control Strip */}
        <div
          data-testid="voice-studio-waveform"
          className="px-4 py-3 bg-black/[0.02] dark:bg-white/[0.02] space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--kora-text-secondary)]">
              <Activity
                className={`w-3.5 h-3.5 ${
                  isAnyAudioActive
                    ? 'text-[var(--kora-accent-text)] animate-pulse'
                    : 'text-[var(--kora-text-muted)]'
                }`}
              />
              <span>
                {synthesizing
                  ? '실시간 음성 합성 · 재생 중'
                  : playingOriginalId || elPlayingVoiceId || stagedPlaying || designPlaying || customPlaying
                    ? '샘플 재생 중'
                    : '파형 모니터 · 재생 대기'}
              </span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <PlaybackElapsedTimer active={isAnyAudioActive} />
              {(playingOriginalId || elPlayingVoiceId || stagedPlaying || designPlaying || customPlaying) && (
                <button
                  type="button"
                  onClick={stopOriginalAudio}
                  className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  <span>정지</span>
                </button>
              )}
            </div>
          </div>

          <div
            aria-hidden="true"
            className="h-11 px-2.5 rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface-2)] flex items-center justify-between gap-[3px] overflow-hidden"
          >
            {WAVEFORM_BASE_BARS.map((heightPct, idx) => (
              <span
                key={idx}
                className={`flex-1 rounded-full transition-opacity ${
                  isAnyAudioActive
                    ? 'bg-[var(--kora-accent)] voice-wave-bar-active'
                    : 'bg-[var(--kora-text-muted)]/35'
                }`}
                style={{
                  height: `${isAnyAudioActive ? Math.max(24, heightPct) : Math.max(18, Math.round(heightPct * 0.52))}%`,
                  animationDelay: isAnyAudioActive ? `${(idx % 8) * 90}ms` : undefined,
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Test Sentence Editor */}
      <div>
        <button
          type="button"
          onClick={() => setTestTextOpen((v) => !v)}
          className="lg:hidden w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-[12px] text-[var(--kora-text-muted)]"
        >
          <span className="truncate">
            테스트 문장: <span className="text-[var(--kora-text-secondary)]">{sampleText}</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${testTextOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <div
          className={`${
            testTextOpen ? 'block' : 'hidden lg:block'
          } px-4 py-3 space-y-2 border-t border-[var(--kora-border)] lg:border-t-0`}
        >
          <label className="block text-[12px] font-semibold text-[var(--kora-text-secondary)]">
            발음 확인 문장
          </label>
          <textarea
            rows={3}
            value={sampleText}
            onChange={(e) => handleSampleTextChange(e.target.value)}
            onBlur={() => persistPreviewSample(sampleText)}
            placeholder="읽어볼 한국어 테스트 문장을 입력해 주세요"
            className="kora-input w-full px-3.5 py-2.5 rounded-xl text-[13px] leading-relaxed resize-none"
          />
        </div>
      </div>
    </section>
  );

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div
        data-testid="voice-studio-workspace"
        className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 space-y-4"
      >
        <main id="appFrame" className="space-y-4">
          {/* Confirmed Top Header + 3-Tab Navigation */}
          <header className="kora-glass-card rounded-2xl p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-border)] flex items-center justify-center text-[var(--kora-accent-text)] shrink-0">
                  <Mic className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-[17px] font-bold leading-tight truncate text-[var(--kora-text)]">
                    보이스 스튜디오
                  </h1>
                  <p className="text-[12px] mt-0.5 truncate text-[var(--kora-text-muted)]">
                    {headerSubtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {characters.length > 0 && (
                  <select
                    value={selectedCharacter?.id || ''}
                    onChange={(e) => {
                userManuallySelectedCharRef.current = true;
                setSelectedCharId(e.target.value);
              }}
                    aria-label="적용 캐릭터 선택"
                    className="kora-input min-h-[42px] px-3 rounded-xl text-[13px] font-medium max-w-[150px] sm:max-w-[190px]"
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <span className="hidden sm:inline-flex px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap tabular-nums bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]">
                  보관함 {allBankVoices.length}개
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void refreshAll()}
                  aria-label="새로고침"
                  className="min-w-[44px] min-h-[44px] rounded-xl kora-btn-glass flex items-center justify-center text-[var(--kora-text-secondary)] shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <nav
              className="kora-surface-tile rounded-xl p-1 grid grid-cols-3 gap-1"
              role="tablist"
              aria-label="보이스 스튜디오 주요 탭"
            >
              {(
                [
                  { id: 'my_voices', label: '내 목소리' },
                  { id: 'voice_create', label: '보이스 제작' },
                  { id: 'external', label: '외부 보이스' },
                ] as const
              ).map((tab) => {
                const active = mainTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-main-tab={tab.id}
                    aria-selected={active}
                    onClick={() => setMainTab(tab.id)}
                    className={`min-h-[44px] px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                        : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-3)]'
                    }`}
                  >
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </header>

          {/* ==================== TAB 1: 내 목소리 ==================== */}
          {mainTab === 'my_voices' && (
            <section id="panel-my_voices" className="space-y-4">
              {/* Mobile Execution Target Switcher (Phone On-Device vs Connected PC) */}
              {!isDesktopApp && (
                <div
                  data-testid="voice-studio-execution-target"
                  aria-label="목소리 생성 위치"
                  className="kora-glass-card rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-bold text-[var(--kora-text)]">목소리 생성 위치</h2>
                    <span className="px-2.5 py-1 rounded-full bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[12px] font-semibold whitespace-nowrap">
                      {effectiveExecutionTarget === 'phone' ? '기기에서 생성 중' : '연결된 PC에서 생성 중'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="voice-target-phone-btn"
                      aria-pressed={effectiveExecutionTarget === 'phone'}
                      onClick={() => void handleSelectExecutionTarget('phone')}
                      className={`p-3 rounded-xl border text-left transition-colors space-y-1 min-h-[64px] ${
                        effectiveExecutionTarget === 'phone'
                          ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)]'
                          : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] hover:border-[var(--kora-border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--kora-text)] whitespace-nowrap">
                          <Smartphone className="w-4 h-4 text-[var(--kora-accent-text)] shrink-0" />
                          <span>기기에서 생성</span>
                        </span>
                        {effectiveExecutionTarget === 'phone' && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-[12px] font-semibold whitespace-nowrap shrink-0">
                            선택됨
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[var(--kora-text-secondary)]">
                        기기에서 바로 오프라인 목소리를 생성합니다.
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="voice-target-pc-btn"
                      aria-pressed={effectiveExecutionTarget === 'pc'}
                      disabled={!pcConnected}
                      onClick={() => void handleSelectExecutionTarget('pc')}
                      className={`p-3 rounded-xl border text-left transition-colors space-y-1 min-h-[64px] ${
                        effectiveExecutionTarget === 'pc'
                          ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)]'
                          : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] hover:border-[var(--kora-border-strong)]'
                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--kora-text)] whitespace-nowrap">
                          <Monitor className="w-4 h-4 text-[var(--kora-accent-text)] shrink-0" />
                          <span>연결된 PC에서 생성</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 ${
                            effectiveExecutionTarget === 'pc'
                              ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                              : pcConnected
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                : 'bg-slate-500/15 text-[var(--kora-text-muted)]'
                          }`}
                        >
                          {effectiveExecutionTarget === 'pc'
                            ? '선택됨'
                            : pcConnected
                              ? 'PC 연결됨'
                              : 'PC 미연결'}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--kora-text-secondary)]">
                        PC Qwen3-TTS 1.7B 엔진으로 고품질 목소리를 생성합니다.
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* Primary 2-Column Equal-Height Cards (items-stretch) */}
              <div
                data-testid="voice-studio-desktop-grid"
                className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
              >
                {/* LEFT CARD: 내 보이스 보관함 */}
                <div
                  data-testid="voice-studio-bank-panel"
                  aria-label="내 보이스 보관함"
                  className="kora-glass-card rounded-2xl p-4 flex flex-col justify-between gap-4 min-w-0"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-[15px] font-bold text-[var(--kora-text)]">내 보이스 보관함</h2>
                        <p className="text-[12px] mt-0.5 text-[var(--kora-text-muted)]">
                          {showMobileDeviceEnvCard
                            ? '등록된 목소리를 온디바이스 Qwen3-TTS가 캐릭터 대사로 복제합니다.'
                            : '등록된 목소리를 Qwen3-TTS 1.7B가 캐릭터 대사로 복제합니다.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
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
                          className="kora-btn-glass min-h-[42px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          {conditioningBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>파일 추가</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMainTab('voice_create')}
                          className="kora-btn-glass min-h-[42px] px-3 rounded-xl text-[12px] font-semibold whitespace-nowrap"
                        >
                          새로 제작
                        </button>
                      </div>
                    </div>

                    {/* Staged Upload Trimmer */}
                    {staged && (() => {
                      const origDur = Math.max(0.8, Number(staged.originalDurationSec.toFixed(1)));
                      const minClipSpan = Math.min(1.0, origDur);
                      const maxTrimStart = Math.max(0, Number((origDur - minClipSpan).toFixed(1)));
                      const safeTrimStart = Math.max(0, Math.min(maxTrimStart, trimStartSec));
                      const minTrimEnd = Math.min(origDur, Number((safeTrimStart + minClipSpan).toFixed(1)));
                      const maxTrimEnd = Math.max(
                        minTrimEnd,
                        Math.min(origDur, Number((safeTrimStart + 15).toFixed(1)))
                      );
                      const safeTrimEnd = Math.max(minTrimEnd, Math.min(maxTrimEnd, trimEndSec));
                      const trimDisabled = maxTrimStart <= 0 && minTrimEnd >= maxTrimEnd;

                      return (
                        <div className="kora-surface-tile rounded-2xl border-[var(--kora-accent)]/45 p-3.5 space-y-3">
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-semibold text-[var(--kora-text)] truncate">{stagedFileName}</span>
                            <span className="text-[12px] text-[var(--kora-text-muted)] tabular-nums shrink-0">
                              {staged.durationSec.toFixed(1)}초
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                            <label className="space-y-1">
                              <span className="text-[12px] text-[var(--kora-text-muted)] tabular-nums">
                                시작 · {safeTrimStart.toFixed(1)}초
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={maxTrimStart}
                                step={0.1}
                                disabled={maxTrimStart <= 0}
                                value={safeTrimStart}
                                onChange={(e) => {
                                  const nextStart = Math.max(0, Math.min(maxTrimStart, Number(e.target.value)));
                                  setTrimStartSec(nextStart);
                                  const nextMinEnd = Math.min(
                                    origDur,
                                    Number((nextStart + minClipSpan).toFixed(1))
                                  );
                                  const nextMaxEnd = Math.max(
                                    nextMinEnd,
                                    Math.min(origDur, Number((nextStart + 15).toFixed(1)))
                                  );
                                  setTrimEndSec((prevEnd) =>
                                    Math.max(nextMinEnd, Math.min(nextMaxEnd, prevEnd))
                                  );
                                }}
                                className="w-full"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[12px] text-[var(--kora-text-muted)] tabular-nums">
                                끝 · {safeTrimEnd.toFixed(1)}초 · 권장 3~15초
                              </span>
                              <input
                                type="range"
                                min={minTrimEnd}
                                max={maxTrimEnd}
                                step={0.1}
                                disabled={trimDisabled || minTrimEnd >= maxTrimEnd}
                                value={safeTrimEnd}
                                onChange={(e) => {
                                  const nextEnd = Math.max(minTrimEnd, Math.min(maxTrimEnd, Number(e.target.value)));
                                  setTrimEndSec(nextEnd);
                                }}
                                className="w-full"
                              />
                            </label>
                          </div>

                          <input
                            type="text"
                            value={stagedName}
                            onChange={(e) => setStagedName(e.target.value)}
                            placeholder="목소리 이름"
                            className="kora-input w-full px-3.5 rounded-xl text-[13px]"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleToggleStagedPlayback}
                              className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {stagedPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3" />}
                              <span>{stagedPlaying ? '정지' : '원본 듣기'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={conditioningBusy}
                              onClick={() => void handleReconditionTrim()}
                              className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Scissors className="w-3 h-3" />
                              <span>구간 적용</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                stopOriginalAudio();
                                rawBufferRef.current = null;
                                setStaged(null);
                              }}
                              className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[12px] font-semibold text-[var(--kora-text-muted)] whitespace-nowrap"
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              disabled={registerBusy}
                              onClick={() => void handleRegisterStagedVoice()}
                              className="min-h-[42px] px-3.5 rounded-xl kora-btn-primary text-[12px] font-semibold inline-flex items-center gap-1 ml-auto whitespace-nowrap"
                            >
                              {registerBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              <span>저장하고 쓰기</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Voice Bank List */}
                    <div id="voiceBankList" className="space-y-2.5">
                      {allBankVoices.length === 0 ? (
                        <div className="kora-surface-tile rounded-xl p-5 text-center space-y-3">
                          <p className="text-[13px] text-[var(--kora-text-muted)] leading-relaxed">
                            등록된 목소리가 없습니다. 음성 파일을 올리거나 보이스 제작 탭에서 새 목소리를 만들어 보세요.
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                              <span>파일 올리기</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMainTab('voice_create')}
                              className="min-h-[42px] px-3 rounded-xl kora-btn-primary text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5 shrink-0" />
                              <span>보이스 제작</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        allBankVoices.map((entry) => {
                          const key = `${entry.source}:${entry.id}`;
                          const hasLocalCopy =
                            entry.source === 'local' || localByPcId.has(entry.id);
                          const hasPcCopy =
                            entry.source === 'pc' ||
                            Boolean(entry.syncedToPc) ||
                            Boolean(entry.pcVoiceId && pcIdSet.has(entry.pcVoiceId));
                          const sourceBadgeLabel =
                            hasLocalCopy && hasPcCopy
                              ? effectiveExecutionTarget === 'phone'
                                ? '기기 · PC'
                                : 'PC · 기기'
                              : entry.source === 'pc'
                                ? 'PC'
                                : '기기';
                          const isUsed =
                            activeProfile.mode === 'cloned_voice' &&
                            ((entry.source === 'pc' && activeProfile.voiceBankId === entry.id) ||
                              (entry.source === 'local' &&
                                (activeProfile.localVoiceBlobId === entry.id ||
                                  (Boolean(entry.pcVoiceId) &&
                                    activeProfile.voiceBankId === entry.pcVoiceId))));
                          const isOriginalPlaying = playingOriginalId === entry.id;
                          const menuOpen = openMenuKey === key;

                          return (
                            <div
                              key={key}
                              className="kora-surface-tile rounded-xl p-3 space-y-2.5 relative"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[13.5px] font-semibold text-[var(--kora-text)] truncate">
                                    {entry.name}
                                  </span>
                                  <span className="text-[12px] text-[var(--kora-text-muted)] tabular-nums shrink-0">
                                    {(entry.durationSec ?? 0).toFixed(1)}초
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-[var(--kora-surface-3)] text-[12px] font-medium text-[var(--kora-text-secondary)] shrink-0 whitespace-nowrap">
                                    {sourceBadgeLabel}
                                  </span>
                                </div>
                                {isUsed && (
                                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[12px] font-semibold shrink-0 whitespace-nowrap">
                                    사용 중
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleUseMyVoice(entry)}
                                  className={`min-h-[42px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                    isUsed
                                      ? 'border border-[var(--kora-accent)]/45 bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                                      : 'kora-btn-primary'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                  <span>{isUsed ? '사용 중' : '이 목소리 쓰기'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void handlePlayOriginalSample(entry)}
                                  className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  {isOriginalPlaying ? (
                                    <Square className="w-3 h-3 fill-current text-[var(--kora-danger)]" />
                                  ) : (
                                    <Play className="w-3 h-3" />
                                  )}
                                  <span>{isOriginalPlaying ? '정지' : '원본 듣기'}</span>
                                </button>

                                <div className="relative ml-auto">
                                  <button
                                    type="button"
                                    aria-label={`${entry.name} 더보기`}
                                    aria-expanded={menuOpen}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (menuOpen) {
                                        setOpenMenuKey(null);
                                        setMenuAnchorEl(null);
                                      } else {
                                        setMenuAnchorEl(e.currentTarget);
                                        setOpenMenuKey(key);
                                      }
                                    }}
                                    className="min-w-[42px] min-h-[42px] rounded-xl kora-btn-glass text-[var(--kora-text-secondary)] flex items-center justify-center"
                                  >
                                    <MoreHorizontal className="w-4 h-4" />
                                  </button>

                                  <AnchoredPortalPopover
                                    open={menuOpen}
                                    anchorEl={menuAnchorEl}
                                    onClose={() => {
                                      setOpenMenuKey(null);
                                      setMenuAnchorEl(null);
                                    }}
                                    align="end"
                                    side="bottom"
                                    role="menu"
                                    className="w-44 rounded-xl border border-[var(--kora-border-strong)] bg-[var(--kora-surface-modal)] backdrop-blur-xl p-1 shadow-xl space-y-0.5"
                                  >
                                    <button
                                      type="button"
                                      disabled={exportingId === entry.id}
                                      onClick={() => void handleExportVoice(entry)}
                                      className="w-full min-h-[42px] px-3 rounded-lg text-left text-[13px] font-medium text-[var(--kora-text)] hover:bg-[var(--kora-surface-2)] flex items-center gap-2 whitespace-nowrap"
                                    >
                                      {isPcDesktopMode ? (
                                        <FolderOpen className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                      ) : (
                                        <Download className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                      )}
                                      <span>{isPcDesktopMode ? '폴더 열기' : '파일 저장'}</span>
                                    </button>

                                    {entry.source === 'local' && pcBankReady && !hasPcCopy && (
                                      <button
                                        type="button"
                                        disabled={syncingId === entry.id}
                                        onClick={() => void handleSendToPc(entry)}
                                        className="w-full min-h-[42px] px-3 rounded-lg text-left text-[13px] font-medium text-[var(--kora-text)] hover:bg-[var(--kora-surface-2)] flex items-center gap-2 whitespace-nowrap"
                                      >
                                        <Send className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                        <span>{syncingId === entry.id ? '보내는 중' : 'PC 보내기'}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleOpenRename(entry)}
                                      className="w-full min-h-[42px] px-3 rounded-lg text-left text-[13px] font-medium text-[var(--kora-text)] hover:bg-[var(--kora-surface-2)] flex items-center gap-2 whitespace-nowrap"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-[var(--kora-text-muted)]" />
                                      <span>이름 변경</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        setMenuAnchorEl(null);
                                        setDeleteVoiceTarget(entry);
                                      }}
                                      className="w-full min-h-[42px] px-3 rounded-lg text-left text-[13px] font-medium text-[var(--kora-danger)] hover:bg-rose-500/10 flex items-center gap-2 whitespace-nowrap"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>삭제</span>
                                    </button>
                                  </AnchoredPortalPopover>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Bottom Status Bar */}
                  <div className="kora-surface-tile rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-[12px] truncate text-[var(--kora-text-secondary)]">
                      {effectiveExecutionTarget === 'phone'
                        ? '기기 보이스 보관함 · 오프라인 우선'
                        : '로컬 보이스 보관함 · 자동 동기화 활성'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {isPcDesktopMode && pcBankFolderPath && (
                        <button
                          type="button"
                          onClick={() => void handleCopyPath('pc-bank-folder', pcBankFolderPath)}
                          className="min-h-[42px] px-2.5 rounded-xl kora-btn-glass text-[12px] font-semibold text-[var(--kora-text-secondary)] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{copiedPathId === 'pc-bank-folder' ? '복사됨' : '경로 복사'}</span>
                        </button>
                      )}
                      {isPcDesktopMode && (
                        <button
                          type="button"
                          onClick={() => void handleOpenPcVoicesFolder()}
                          className="min-h-[42px] px-2.5 rounded-xl kora-btn-tonal text-[12px] font-semibold whitespace-nowrap"
                        >
                          폴더 열기
                        </button>
                      )}
                      <span className="text-[12px] font-semibold whitespace-nowrap tabular-nums text-[var(--kora-accent-text)]">
                        정상
                      </span>
                    </div>
                  </div>
                </div>

                {/* RIGHT CARD: PC 음성 모델 관리 (핵심 3종) OR 모바일 기기 음성 모델 관리 (핵심 2종) */}
                {showMobileDeviceEnvCard ? (
                  <div
                    data-testid="voice-studio-device-env-card"
                    aria-label="기기 온디바이스 음성 모델 상태"
                    className="kora-glass-card rounded-2xl p-4 flex flex-col justify-between gap-4 min-w-0"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-bold text-[var(--kora-text)] truncate">
                            기기 음성 모델 관리
                          </h2>
                          <p className="text-[12px] mt-0.5 tabular-nums text-[var(--kora-text-muted)]">
                            설치됨 {visibleMobileInstalledCount} / {mobileCoreModels.length} · 핵심 모델만 표시
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 ${
                            androidVoxCpm2Installed || androidQwen3BaseInstalled
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          {androidVoxCpm2Installed || androidQwen3BaseInstalled ? '준비됨' : '설치 필요'}
                        </span>
                      </div>

                      {androidActiveDownload && (
                        <div className="kora-surface-tile rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center justify-between text-[12px] text-[var(--kora-text-muted)]">
                            <span className="truncate">{androidActiveDownload.phase}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="tabular-nums">
                                {Math.round(androidActiveDownload.percent)}%
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCancelAndroidInstall()}
                                className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] text-[12px] font-semibold whitespace-nowrap"
                              >
                                취소
                              </button>
                            </div>
                          </div>
                          <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--kora-accent)] transition-all duration-300"
                              style={{
                                width: `${Math.max(4, Math.min(100, Math.round(androidActiveDownload.percent || 4)))}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      <div id="mobileModelList" className="space-y-2.5">
                        {mobileCoreModels.map((m) => {
                          const isQwen3 = m.kind === 'qwen3_tts';
                          const busy = isQwen3
                            ? androidQwen3Busy &&
                              (!androidQwen3InstallingId || androidQwen3InstallingId === m.id)
                            : androidInstallingId === m.id;
                          const sizeLabel = formatBytesHuman(m.sizeBytes) || m.sizeHint;
                          const isSelectedTts =
                            Boolean(m.ttsProvider) && routing.ttsProvider === m.ttsProvider;
                          return (
                            <div
                              key={m.id}
                              data-testid={`mobile-core-model-${m.id}`}
                              className={`kora-surface-tile rounded-xl p-3 flex items-center justify-between gap-2 ${
                                m.recommended
                                  ? 'border border-[var(--kora-accent)]/35'
                                  : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <HardDrive className="w-3.5 h-3.5 text-[var(--kora-text-muted)] shrink-0" />
                                  <span className="text-[13px] font-semibold text-[var(--kora-text)] truncate">
                                    {m.name}
                                  </span>
                                  {m.recommended && (
                                    <span className="px-2 py-0.5 rounded-md bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[12px] font-semibold whitespace-nowrap">
                                      추천
                                    </span>
                                  )}
                                </div>
                                <p className="text-[12px] text-[var(--kora-text-muted)] mt-0.5 tabular-nums">
                                  {m.roleTag}
                                  {sizeLabel ? ` · ${sizeLabel}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {m.installed && m.ttsProvider && (
                                  <button
                                    type="button"
                                    disabled={isSelectedTts}
                                    onClick={() => {
                                      if (!m.ttsProvider) return;
                                      void updateRoutingPatch({
                                        enabled: true,
                                        koreanLanguageLock: true,
                                        ttsProvider: m.ttsProvider,
                                      });
                                      showToast(`${m.name} 모델을 기본 음성 엔진으로 선택했습니다.`);
                                    }}
                                    className={`min-h-[42px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                      isSelectedTts
                                        ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] border border-[var(--kora-accent)]/35'
                                        : 'kora-btn-tonal'
                                    }`}
                                  >
                                    {isSelectedTts && <Check className="w-3.5 h-3.5 shrink-0" />}
                                    <span>{isSelectedTts ? '선택됨' : '선택'}</span>
                                  </button>
                                )}
                                {m.installed ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteVoiceModelTarget({
                                        target: 'android',
                                        id: m.id,
                                        name: m.name,
                                        sizeLabel,
                                      })
                                    }
                                    className="min-h-[42px] px-3 rounded-xl border border-[var(--kora-danger)]/40 bg-[var(--kora-danger)]/12 text-[var(--kora-danger)] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>삭제</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy || Boolean(androidActiveDownload)}
                                    onClick={() =>
                                      isQwen3
                                        ? void handleInstallAndroidQwen3(m.id, m.name)
                                        : void handleInstallAndroidBasic(m.id, m.name)
                                    }
                                    className="min-h-[42px] px-3 rounded-xl kora-btn-primary text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                                  >
                                    {busy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span>{busy ? '받는 중' : '받기'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    data-testid="voice-studio-pc-env-card"
                    aria-label="PC 음성 모델 관리"
                    className="kora-glass-card rounded-2xl p-4 flex flex-col justify-between gap-4 min-w-0"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-bold text-[var(--kora-text)]">
                            PC 음성 모델 관리
                          </h2>
                          <p className="text-[12px] mt-0.5 tabular-nums text-[var(--kora-text-muted)]">
                            설치됨 {visiblePcInstalledCount} / {visiblePcTotalCount} · 핵심 모델만 표시
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 ${
                            pcConnected
                              ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                              : 'bg-slate-500/15 text-[var(--kora-text-muted)]'
                          }`}
                        >
                          {pcConnected ? 'PC 연결됨' : '연결 대기'}
                        </span>
                      </div>

                      {/* Active PC Install Progress Bar */}
                      {pcInstallStatus?.running && (
                        <div className="rounded-xl border border-[var(--kora-accent)]/35 bg-[var(--kora-accent-soft)] p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-semibold text-[var(--kora-accent-text)] truncate">
                              {pcInstallStatus.message || `${pcInstallStatus.artifactName || '음성 모델'} 설치 중`}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-semibold tabular-nums text-[var(--kora-accent-text)]">
                                {Math.round(pcInstallStatus.percent || 0)}%
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCancelPcInstall()}
                                className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] text-[12px] font-semibold whitespace-nowrap"
                              >
                                취소
                              </button>
                            </div>
                          </div>
                          <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--kora-accent)] transition-all duration-300"
                              style={{
                                width: `${Math.max(4, Math.min(100, Math.round(pcInstallStatus.percent || 4)))}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Core 3 PC Voice Models List */}
                      <div id="pcModelList" className="space-y-2.5">
                        {visiblePcModels.length === 0 ? (
                          <div className="kora-surface-tile rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <p className="text-[12px] text-[var(--kora-text-muted)]">
                              PC 서버에 연결하면 핵심 음성 모델 3종 상태가 표시됩니다.
                            </p>
                            <button
                              type="button"
                              onClick={() => void refreshAll(false)}
                              className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>다시 확인</span>
                            </button>
                          </div>
                        ) : (
                          visiblePcModels.map((model) => {
                            const sizeLabel =
                              formatBytesHuman(model.sizeBytes) || model.sizeHint || '용량 확인 중';
                            const statusText =
                              model.status === 'running'
                                ? '실행 중'
                                : model.installed
                                  ? '준비됨'
                                  : '미설치';
                            const installingThis =
                              pcInstallingId === model.id ||
                              (pcInstallStatus?.running && pcInstallStatus.artifactId === model.id);
                            const guide = describeVoiceModelGuide(model);
                            const pcTtsProvider: RonaVoiceTtsProvider | null =
                              model.id === 'tts-voxcpm2-q8'
                                ? 'pc_voxcpm2_tts'
                                : model.id === 'tts-qwen3-1.7b-base'
                                  ? 'pc_qwen3_tts_clone'
                                  : null;
                            const isSelectedPcTts =
                              Boolean(pcTtsProvider) && routing.ttsProvider === pcTtsProvider;
                            const isTopRecommended = model.id === 'tts-voxcpm2-q8';

                            return (
                              <div
                                key={model.id}
                                data-testid={`pc-core-model-${model.id}`}
                                className={`kora-surface-tile rounded-xl p-3 space-y-2 ${
                                  isTopRecommended
                                    ? 'border border-[var(--kora-accent)]/35'
                                    : ''
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-[13.5px] font-semibold text-[var(--kora-text)] truncate">
                                        {model.name}
                                      </span>
                                      {isTopRecommended && (
                                        <span className="px-2 py-0.5 rounded-md bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] text-[12px] font-semibold whitespace-nowrap">
                                          추천
                                        </span>
                                      )}
                                      <span className="px-2 py-0.5 rounded-md bg-[var(--kora-surface-3)] text-[12px] font-medium text-[var(--kora-text-secondary)] whitespace-nowrap">
                                        {guide.roleTag}
                                      </span>
                                    </div>
                                    <p className="text-[12px] text-[var(--kora-text-muted)] tabular-nums">
                                      {sizeLabel} · {statusText}
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {model.installed && pcTtsProvider && (
                                      <button
                                        type="button"
                                        disabled={isSelectedPcTts}
                                        onClick={() => {
                                          void updateRoutingPatch({
                                            enabled: true,
                                            koreanLanguageLock: true,
                                            ttsProvider: pcTtsProvider,
                                          });
                                          showToast(`${model.name} 모델을 기본 음성 엔진으로 선택했습니다.`);
                                        }}
                                        className={`min-h-[42px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                          isSelectedPcTts
                                            ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] border border-[var(--kora-accent)]/35'
                                            : 'kora-btn-tonal'
                                        }`}
                                      >
                                        {isSelectedPcTts && <Check className="w-3.5 h-3.5 shrink-0" />}
                                        <span>{isSelectedPcTts ? '선택됨' : '선택'}</span>
                                      </button>
                                    )}
                                    {model.installed && status?.pcAllowed ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteVoiceModelTarget({
                                            target: 'pc',
                                            id: model.id,
                                            name: model.name,
                                            sizeLabel,
                                          })
                                        }
                                        className="min-h-[42px] px-3 rounded-xl border border-[var(--kora-danger)]/40 bg-[var(--kora-danger)]/12 text-[var(--kora-danger)] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                        <span>삭제</span>
                                      </button>
                                    ) : !model.installed && status?.pcAllowed ? (
                                      <button
                                        type="button"
                                        disabled={Boolean(pcInstallStatus?.running) || installingThis}
                                        onClick={() => void handleInstallPcArtifact(model.id, model.name)}
                                        className="min-h-[42px] px-3 rounded-xl kora-btn-primary text-[12px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                      >
                                        {installingThis ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Download className="w-3.5 h-3.5" />
                                        )}
                                        <span>받기</span>
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Character Voice Assignment Panel */}
              {characters.length > 0 && (
                <section
                  data-testid="voice-studio-character-panel"
                  aria-label="캐릭터별 목소리 배정"
                  className="kora-glass-card rounded-2xl overflow-hidden divide-y divide-[var(--kora-border)]"
                >
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Users className="w-4 h-4 text-[var(--kora-accent-text)] shrink-0" />
                      <h2 className="text-[15px] font-bold text-[var(--kora-text)] truncate">
                        캐릭터별 목소리 배정
                      </h2>
                    </div>
                    <span className="text-[12px] font-semibold text-[var(--kora-text-muted)] tabular-nums">
                      {characters.length}명
                    </span>
                  </div>
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-[210px] overflow-y-auto">
                    {characters.map((ch) => {
                      const active = ch.id === selectedCharacter?.id;
                      const assigned = describeCharacterVoice(ch, allBankVoices, elVoices, routing);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                        userManuallySelectedCharRef.current = true;
                        setSelectedCharId(ch.id);
                      }}
                          className={`p-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 min-w-0 ${
                            active
                              ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)]'
                              : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] hover:border-[var(--kora-border-strong)]'
                          }`}
                        >
                          {ch.avatar ? (
                            <img
                              src={ch.avatar}
                              alt={ch.name}
                              className="w-9 h-9 rounded-lg object-cover shrink-0 border border-[var(--kora-border)]"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-[var(--kora-surface-3)] text-[var(--kora-text)] font-bold text-[12px] flex items-center justify-center shrink-0">
                              {ch.name.slice(0, 1)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-bold text-[var(--kora-text)] truncate">
                              {ch.name}
                            </p>
                            <p
                              className={`text-[12px] truncate mt-0.5 ${
                                assigned.kind === 'inherit'
                                  ? 'text-[var(--kora-text-muted)]'
                                  : 'text-[var(--kora-accent-text)] font-medium'
                              }`}
                            >
                              {assigned.label}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Bottom 2-Column Equal-Height Cards: Live Preview & Voice Fine-Tuning */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                {renderLivePreviewPanel()}

                <section
                  data-testid="voice-studio-tuning-panel"
                  aria-label="음성 세부 조정"
                  className="kora-glass-card rounded-2xl overflow-hidden divide-y divide-[var(--kora-border)] flex flex-col justify-between"
                >
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <SlidersHorizontal className="w-4 h-4 text-[var(--kora-accent-text)] shrink-0" />
                      <h2 className="text-[15px] font-bold text-[var(--kora-text)] truncate">
                        음성 세부 조정
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResetTuning()}
                      className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>기본값</span>
                    </button>
                  </div>

                  <div className="p-4 space-y-4 flex-1">
                    {!(isUsingElevenLabs && !activeElCaps.supportsSpeed) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <label className="space-y-1.5 block">
                          <div className="flex items-center justify-between text-[13px]">
                            <span className="font-semibold text-[var(--kora-text)]">말하기 속도</span>
                            <span className="font-mono font-semibold text-[var(--kora-accent-text)] tabular-nums">
                              {effectiveSpeed.toFixed(2)}x
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="말하기 속도"
                            data-testid="voice-speed-slider"
                            min={0}
                            max={200}
                            step={5}
                            value={speedToSliderPos(effectiveSpeed)}
                            onChange={(e) => {
                              const nextSpeed = sliderPosToSpeed(Number(e.target.value));
                              if (selectedCharacter) {
                                void updateSelectedCharacterProfile({ speed: nextSpeed });
                              }
                            }}
                            className="w-full"
                          />
                          <div className="flex justify-between text-[12px] text-[var(--kora-text-muted)] tabular-nums">
                            <span>0.5x 느리게</span>
                            <span>1.0x 보통</span>
                            <span>2.0x 빠르게</span>
                          </div>
                        </label>

                        {!isUsingElevenLabs && (
                          <label className="space-y-1.5 block">
                            <div className="flex items-center justify-between text-[13px]">
                              <span className="font-semibold text-[var(--kora-text)]">목소리 톤</span>
                              <span className="font-mono font-semibold text-[var(--kora-accent-text)] tabular-nums">
                                {effectivePitch.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              aria-label="목소리 톤"
                              min={0.5}
                              max={1.5}
                              step={0.05}
                              value={effectivePitch}
                              onChange={(e) => {
                                const nextPitch = Number(e.target.value);
                                if (selectedCharacter) {
                                  void updateSelectedCharacterProfile({ pitch: nextPitch });
                                }
                              }}
                              className="w-full"
                            />
                            <div className="flex justify-between text-[12px] text-[var(--kora-text-muted)] tabular-nums">
                              <span>0.5 낮게</span>
                              <span>1.0 기본</span>
                              <span>1.5 높게</span>
                            </div>
                          </label>
                        )}
                      </div>
                    )}

                    <label className="space-y-1.5 block">
                      <span className="text-[13px] font-semibold text-[var(--kora-text)] block">
                        대사 읽기 범위
                      </span>
                      <select
                        aria-label="대사 읽기 범위"
                        value={effectiveReadingScope}
                        onChange={(e) => {
                          const next = fromReadingScopeValue(e.target.value as ReadingScopeValue);
                          void updateRoutingPatch({
                            readNarrationByDefault: next.readNarration,
                            quoteFilter: next.quoteFilter,
                          });
                          if (selectedCharacter) {
                            void updateSelectedCharacterProfile({
                              readNarration: next.readNarration,
                              quoteFilter: next.quoteFilter,
                            });
                          }
                        }}
                        className="kora-input w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-[13px] font-medium"
                      >
                        {READING_SCOPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="pt-2 border-t border-[var(--kora-border)] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <label
                          htmlFor="voice-studio-min-stream-chars"
                          className="text-[13px] font-semibold text-[var(--kora-text)] block"
                        >
                          최소 생성 글자 수
                        </label>
                        <p className="text-[12px] text-[var(--kora-text-muted)]">
                          답변이 이 글자 수 이상 모이면 첫 문장부터 자연스럽게 낭독을 시작합니다
                        </p>
                      </div>
                      <input
                        id="voice-studio-min-stream-chars"
                        data-testid="voice-studio-min-stream-chars-input"
                        type="number"
                        min={0}
                        max={400}
                        step={5}
                        value={routing.minStreamCharsBeforeTts ?? 30}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          void updateRoutingPatch({
                            minStreamCharsBeforeTts: Number.isFinite(parsed)
                              ? Math.max(0, Math.min(400, parsed))
                              : 30,
                          });
                        }}
                        className="kora-input w-24 min-h-[44px] px-3 py-2 rounded-xl text-right text-[14px] font-semibold tabular-nums text-[var(--kora-text)] shrink-0"
                      />
                    </div>

                    <div className="pt-2 border-t border-[var(--kora-border)] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[var(--kora-text)]">
                          대화 답변 자동 낭독
                        </p>
                        <p className="text-[12px] text-[var(--kora-text-muted)]">
                          캐릭터가 대답하면 선택한 목소리로 바로 읽어줍니다
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(effectiveAutoRead)}
                        onClick={() => {
                          const nextVal = !effectiveAutoRead;
                          void updateRoutingPatch({ autoPlayAssistantReplies: nextVal });
                          if (selectedCharacter) {
                            void updateSelectedCharacterProfile({ autoPlayReplies: nextVal });
                          }
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-[var(--kora-border-strong)] transition-colors ${
                          effectiveAutoRead ? 'bg-[var(--kora-accent)]' : 'bg-[var(--kora-surface-3)]'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full shadow-sm transition-transform ${
                            effectiveAutoRead
                              ? 'translate-x-[21px] bg-[var(--kora-accent-ink)]'
                              : 'translate-x-[2px] bg-[var(--kora-surface-modal)] dark:bg-[var(--kora-text)]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </section>
          )}

          {/* ==================== TAB 2: 보이스 제작 (모바일 단독 지원 · 세로 여백 압축) ==================== */}
          {mainTab === 'voice_create' && (
            <section id="panel-voice_create" className="space-y-3 sm:space-y-4">
              {/* Compact Mode Switch Bar */}
              <div className="kora-glass-card rounded-2xl p-2.5 sm:p-3 space-y-2">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                  <div
                    className="kora-surface-tile rounded-xl p-1 grid grid-cols-2 gap-1 w-full lg:w-80 shrink-0"
                    role="tablist"
                    aria-label="보이스 제작 모드"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={createMode === 'design'}
                      onClick={() => setCreateMode('design')}
                      className={`min-h-[42px] px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors ${
                        createMode === 'design'
                          ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                          : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-3)]'
                      }`}
                    >
                      보이스 디자인
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={createMode === 'custom'}
                      onClick={() => setCreateMode('custom')}
                      className={`min-h-[42px] px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors ${
                        createMode === 'custom'
                          ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                          : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-3)]'
                      }`}
                    >
                      커스텀 보이스
                    </button>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-2 min-w-0 flex-1">
                    <p className="hidden sm:block text-[12px] text-[var(--kora-text-muted)] truncate min-w-0">
                      {createMode === 'design'
                        ? '글로 원하는 목소리를 묘사해 새 캐릭터 샘플을 직접 만듭니다.'
                        : '참조 녹음 없이 기본 화자 9종과 감정 지시문으로 대사를 합성합니다.'}
                    </p>
                    <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
                      <span
                        data-testid="voice-create-model-badge"
                        className={`px-2.5 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 ${
                          activeCreateModelReady
                            ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {activeCreateModelBadge}
                      </span>
                      {!activeCreateModelReady && canInstallActiveCreateModel && (
                        <button
                          type="button"
                          data-testid="voice-create-install-btn"
                          disabled={
                            activeCreateTarget === 'pc'
                              ? Boolean(pcInstallStatus?.running) || activeCreateModelInstalling
                              : Boolean(androidActiveDownload) || activeCreateModelInstalling
                          }
                          onClick={() =>
                            activeCreateTarget === 'pc'
                              ? void handleInstallPcArtifact(activeCreateModelId, activeCreateModelName)
                              : void handleInstallAndroidQwen3(activeCreateModelId, activeCreateModelName)
                          }
                          className="min-h-[42px] px-3.5 rounded-xl kora-btn-primary text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {activeCreateModelInstalling ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>{activeCreateModelInstalling ? '받는 중' : '받기'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {activeCreateDownloadProgress && (
                  <div className="rounded-xl border border-[var(--kora-accent)]/35 bg-[var(--kora-accent-soft)] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-[var(--kora-accent-text)] truncate">
                        {activeCreateDownloadProgress.label}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold tabular-nums text-[var(--kora-accent-text)]">
                          {activeCreateDownloadProgress.percent}%
                        </span>
                        <button
                          type="button"
                          onClick={activeCreateDownloadProgress.onCancel}
                          className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] text-[12px] font-semibold whitespace-nowrap"
                        >
                          취소
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--kora-accent)] transition-all duration-300"
                        style={{
                          width: `${Math.max(4, Math.min(100, activeCreateDownloadProgress.percent || 4))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* MODE A: 보이스 디자인 (모바일 컴팩트 여백 + 2열 items-stretch) */}
              {createMode === 'design' && (
                <div id="subpanel-design" className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-stretch">
                  <div className="kora-glass-card rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 sm:gap-4">
                    <div className="space-y-2.5 sm:space-y-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="voice-design-description"
                          className="block text-[13px] font-semibold text-[var(--kora-text)]"
                        >
                          목소리 묘사
                        </label>
                        <textarea
                          id="voice-design-description"
                          rows={2}
                          value={designDescription}
                          onChange={(e) => setDesignDescription(e.target.value)}
                          placeholder="예: 따뜻하고 차분한 20대 여성 목소리, 부드러운 말투"
                          className="kora-input w-full min-h-[68px] sm:min-h-[84px] px-3.5 py-2.5 rounded-xl text-[13px] resize-none leading-relaxed"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="voice-design-sample-text"
                          className="block text-[13px] font-semibold text-[var(--kora-text)]"
                        >
                          생성할 샘플 대사
                        </label>
                        <input
                          id="voice-design-sample-text"
                          type="text"
                          value={designSampleText}
                          onChange={(e) => setDesignSampleText(e.target.value)}
                          placeholder="생성할 샘플 한국어 대사를 입력해 주세요"
                          className="kora-input w-full px-3.5 rounded-xl text-[13px]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-semibold text-[var(--kora-text-secondary)]">말하기 속도</span>
                          <span className="font-mono font-semibold tabular-nums text-[var(--kora-accent-text)]">
                            {designSpeed.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="보이스 디자인 말하기 속도"
                          min={0.8}
                          max={1.2}
                          step={0.05}
                          value={designSpeed}
                          onChange={(e) => setDesignSpeed(Number(e.target.value))}
                          className="w-full"
                        />
                        <div className="flex items-center justify-between text-[12px] tabular-nums text-[var(--kora-text-muted)]">
                          <span>0.8x 느리게</span>
                          <span>1.0x 보통</span>
                          <span>1.2x 빠르게</span>
                        </div>
                      </div>
                    </div>

                    {designBusy ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="kora-btn-glass min-h-[44px] rounded-xl px-3 text-[13px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap opacity-80">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[var(--kora-accent-text)]" />
                          <span>목소리 생성 중</span>
                        </div>
                        <button
                          type="button"
                          data-testid="voice-design-cancel-btn"
                          onClick={() => void handleCancelVoiceDesign()}
                          className="min-h-[44px] rounded-xl px-3 bg-[var(--kora-danger)]/15 border border-[var(--kora-danger)]/40 text-[var(--kora-danger)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <X className="w-4 h-4 shrink-0" />
                          <span>생성 취소</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!voiceDesignReadyNow}
                        onClick={() => void handleGenerateVoiceDesign()}
                        className="kora-btn-primary w-full min-h-[44px] rounded-xl px-4 text-[14px] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50"
                      >
                        <span>목소리 샘플 생성하기</span>
                      </button>
                    )}
                  </div>

                  <div className="kora-glass-card rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 sm:gap-4">
                    <div className="space-y-2.5 sm:space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-[15px] font-bold text-[var(--kora-text)]">생성 결과 미리듣기</h2>
                          <p className="text-[12px] mt-0.5 text-[var(--kora-text-muted)]">
                            마음에 들면 보관함에 저장해 채팅 목소리 복제에 바로 씁니다.
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 ${
                            designBusy
                              ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                              : designResult
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                : 'bg-[var(--kora-surface-2)] text-[var(--kora-text-muted)]'
                          }`}
                        >
                          {designBusy ? '생성 중' : designResult ? '생성 완료' : '대기 중'}
                        </span>
                      </div>

                      <div className="kora-surface-tile rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={!designResult}
                            onClick={() => void handleToggleDesignPlayback()}
                            aria-label="미리듣기 재생"
                            className="w-11 h-11 rounded-xl kora-btn-primary shrink-0 inline-flex items-center justify-center disabled:opacity-45"
                          >
                            {designPlaying ? (
                              <Square className="w-4 h-4 fill-current" />
                            ) : (
                              <Play className="w-4 h-4 fill-current" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold truncate text-[var(--kora-text)]">
                              {designResult
                                ? designPlaying
                                  ? '생성 샘플 재생 중'
                                  : '샘플 미리듣기 준비됨'
                                : '생성된 샘플이 여기에 표시됩니다'}
                            </p>
                            <p className="text-[12px] tabular-nums text-[var(--kora-text-muted)]">
                              24kHz WAV · Qwen3-TTS
                              {designResult?.durationSec ? ` · ${designResult.durationSec.toFixed(1)}초` : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="voice-design-save-name"
                          className="block text-[13px] font-semibold text-[var(--kora-text)]"
                        >
                          보관함 저장 이름
                        </label>
                        <input
                          id="voice-design-save-name"
                          type="text"
                          value={designSaveName}
                          onChange={(e) => setDesignSaveName(e.target.value)}
                          placeholder="보관함에 저장할 목소리 이름"
                          className="kora-input w-full px-3.5 rounded-xl text-[13px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={designBusy || !voiceDesignReadyNow}
                        onClick={() => void handleGenerateVoiceDesign()}
                        className="kora-btn-glass min-h-[44px] rounded-xl px-3 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        <RotateCcw className="w-4 h-4 shrink-0" />
                        <span>다시 뽑기</span>
                      </button>
                      <button
                        type="button"
                        disabled={!designResult || designSaving}
                        onClick={() => void handleSaveDesignToBank()}
                        className="kora-btn-primary min-h-[44px] rounded-xl px-3 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        {designSaving ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Check className="w-4 h-4 shrink-0" />
                        )}
                        <span>{designSaving ? '저장 중' : '보관함에 저장'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* MODE B: 커스텀 보이스 (모바일 컴팩트 여백 + 9종 화자 행 우선 Grid + 미리듣기/캐릭터 적용) */}
              {createMode === 'custom' && (
                <div id="subpanel-custom" className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-stretch">
                  <div className="kora-glass-card rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 sm:gap-4">
                    <div className="space-y-2.5 sm:space-y-3">
                      <div>
                        <h2 className="text-[15px] font-bold text-[var(--kora-text)]">기본 화자 선택 · 9종</h2>
                        <p className="text-[12px] mt-0.5 text-[var(--kora-text-muted)]">
                          참조 녹음 없이 바로 쓸 수 있는 기본 화자입니다.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {QWEN3_CUSTOM_SPEAKERS.map((sp) => {
                          const selected = sp.id === customSpeakerId;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setCustomSpeakerId(sp.id)}
                              className={`min-h-[52px] sm:min-h-[58px] px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border text-left transition-colors flex flex-col justify-center gap-0.5 ${
                                selected
                                  ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)]'
                                  : 'border-[var(--kora-border)] bg-[var(--kora-surface-2)] hover:border-[var(--kora-border-strong)]'
                              }`}
                            >
                              <span
                                className={`text-[13px] font-bold truncate ${
                                  selected ? 'text-[var(--kora-accent-text)]' : 'text-[var(--kora-text)]'
                                }`}
                              >
                                {sp.id}
                              </span>
                              <span className="text-[12px] text-[var(--kora-text-muted)] truncate">
                                {sp.subtitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="kora-surface-tile rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--kora-text-secondary)]">선택된 화자</span>
                      <span className="text-[13px] font-bold text-[var(--kora-accent-text)] whitespace-nowrap">
                        {selectedCustomSpeaker.id} · {selectedCustomSpeaker.subtitle}
                      </span>
                    </div>
                  </div>

                  <div className="kora-glass-card rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 sm:gap-4">
                    <div className="space-y-2.5 sm:space-y-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="custom-voice-instruction"
                          className="block text-[13px] font-semibold text-[var(--kora-text)]"
                        >
                          감정 · 말투 지시
                        </label>
                        <input
                          id="custom-voice-instruction"
                          type="text"
                          value={customInstruction}
                          onChange={(e) => setCustomInstruction(e.target.value)}
                          placeholder="예: 따뜻하고 친근한 어조로 말해 주세요"
                          className="kora-input w-full px-3.5 rounded-xl text-[13px]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="custom-voice-preview-text"
                          className="block text-[13px] font-semibold text-[var(--kora-text)]"
                        >
                          미리듣기 대사
                        </label>
                        <textarea
                          id="custom-voice-preview-text"
                          rows={2}
                          value={customPreviewText}
                          onChange={(e) => setCustomPreviewText(e.target.value)}
                          placeholder="선택한 화자로 읽어볼 한국어 대사를 입력해 주세요"
                          className="kora-input w-full min-h-[68px] sm:min-h-[84px] px-3.5 py-2.5 rounded-xl text-[13px] resize-none leading-relaxed"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {customPreviewBusy ? (
                        <button
                          type="button"
                          data-testid="custom-voice-cancel-btn"
                          onClick={() => void handleCancelCustomVoicePreview()}
                          className="min-h-[44px] rounded-xl px-3 bg-[var(--kora-danger)]/15 border border-[var(--kora-danger)]/40 text-[var(--kora-danger)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <X className="w-4 h-4 shrink-0" />
                          <span>합성 취소</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!customVoiceReadyNow}
                          onClick={() => void handlePreviewCustomVoice()}
                          className="kora-btn-glass min-h-[44px] rounded-xl px-3 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                        >
                          {customPlaying ? (
                            <Square className="w-3.5 h-3.5 fill-current text-[var(--kora-danger)] shrink-0" />
                          ) : (
                            <Volume2 className="w-4 h-4 shrink-0" />
                          )}
                          <span>{customPlaying ? '정지' : '미리듣기'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={customApplying || !selectedCharacter}
                        onClick={() => void handleApplyCustomVoiceToCharacter()}
                        className="kora-btn-primary min-h-[44px] rounded-xl px-3 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        {customApplying ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Check className="w-4 h-4 shrink-0" />
                        )}
                        <span>캐릭터에 적용</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ==================== TAB 3: 외부 보이스 ==================== */}
          {mainTab === 'external' && (
            <section id="panel-external" className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              {renderElevenLabsSection(false)}
              {renderLivePreviewPanel()}
            </section>
          )}
        </main>
      </div>

      {/* 2-Step Confirmation Modal for Voice Bank Entry Deletion */}
      {deleteVoiceTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="목소리 삭제 확인"
          onClick={() => {
            if (!deletingVoice) setDeleteVoiceTarget(null);
          }}
        >
          <div
            className="kora-glass-modal w-full max-w-sm rounded-2xl border-[var(--kora-danger)]/40 p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-[15px] font-bold text-[var(--kora-text)]">
                  이 목소리를 삭제할까요?
                </h3>
                <p className="text-[13px] font-semibold text-[var(--kora-text)] truncate tabular-nums">
                  {deleteVoiceTarget.name}
                  {typeof deleteVoiceTarget.durationSec === 'number'
                    ? ` · ${deleteVoiceTarget.durationSec.toFixed(1)}초`
                    : ''}
                </p>
                <p className="text-[12px] text-[var(--kora-text-muted)] leading-relaxed">
                  보관함에서 선택한 목소리를 영구 삭제합니다. 이 목소리를 사용 중인 캐릭터의 연결도 함께 해제됩니다.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={deletingVoice}
                onClick={() => setDeleteVoiceTarget(null)}
                className="kora-btn-glass min-h-[42px] px-3 rounded-xl text-[13px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={deletingVoice}
                onClick={() => void handleConfirmDeleteVoice()}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)] text-[var(--kora-accent-ink)] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {deletingVoice && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{deletingVoice ? '삭제 중' : '영구 삭제'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Confirmation Modal for Voice Model Deletion */}
      {deleteVoiceModelTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="음성 모델 영구 삭제 확인"
          onClick={() => {
            if (!deletingVoiceModel) setDeleteVoiceModelTarget(null);
          }}
        >
          <div
            className="kora-glass-modal w-full max-w-sm rounded-2xl border-[var(--kora-danger)]/40 p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--kora-danger)]/15 text-[var(--kora-danger)] flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-[15px] font-bold text-[var(--kora-text)]">
                  음성 모델을 영구 삭제할까요?
                </h3>
                <p className="text-[13px] font-semibold text-[var(--kora-text)] truncate">
                  {deleteVoiceModelTarget.name}
                  {deleteVoiceModelTarget.sizeLabel ? ` · ${deleteVoiceModelTarget.sizeLabel}` : ''}
                </p>
                <p className="text-[12px] text-[var(--kora-text-muted)] leading-relaxed">
                  실행 중인 음성 엔진을 안전하게 중지한 뒤 설치된 모델 파일을 완전히 삭제합니다. 필요할 때 언제든 다시 설치할 수 있습니다.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={deletingVoiceModel}
                onClick={() => setDeleteVoiceModelTarget(null)}
                className="kora-btn-glass min-h-[42px] px-3 rounded-xl text-[13px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={deletingVoiceModel}
                onClick={() => void handleConfirmDeleteVoiceModel()}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-danger)] text-[var(--kora-accent-ink)] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {deletingVoiceModel && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{deletingVoiceModel ? '삭제 중' : '영구 삭제'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Voice Dialog */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!renameBusy) setRenameTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="목소리 이름 변경"
            className="kora-glass-modal w-full max-w-sm rounded-2xl p-4 sm:p-5 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[15px] font-bold text-[var(--kora-text)]">목소리 이름 변경</h3>
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') void handleConfirmRename();
              }}
              placeholder="새 목소리 이름"
              className="kora-input w-full min-h-[44px] px-3.5 rounded-xl text-[13px]"
              autoFocus
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={renameBusy}
                onClick={() => setRenameTarget(null)}
                className="kora-btn-glass min-h-[42px] px-3 rounded-xl text-[13px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={renameBusy || !renameDraft.trim()}
                onClick={() => void handleConfirmRename()}
                className="kora-btn-primary min-h-[42px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45"
              >
                {renameBusy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{renameBusy ? '저장 중' : '저장'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,28rem)]">
          <div
            className={`rounded-2xl border px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2.5 text-[13px] font-medium ${
              toast.isError
                ? 'border-[var(--kora-danger)]/50 bg-[var(--kora-danger)] text-[var(--kora-accent-ink)]'
                : 'kora-glass-modal border-[var(--kora-accent-border)] text-[var(--kora-text)]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {toast.isError ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[var(--kora-accent-text)] shrink-0" />
              )}
              <span className="break-words">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className={`min-h-[42px] px-3 rounded-xl text-[12px] font-semibold shrink-0 whitespace-nowrap ${
                toast.isError
                  ? 'bg-black/15 text-[var(--kora-accent-ink)]'
                  : 'kora-btn-glass text-[var(--kora-text-secondary)]'
              }`}
            >
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
