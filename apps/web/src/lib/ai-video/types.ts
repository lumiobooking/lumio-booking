import type { AvAspect, AvStatus, EditScript } from '@/lib/ai-video/script';
import type { FootageAnalysis } from '@/lib/ai-video/vision';

/**
 * What the API's /ai-video routes send the video desk. rt350: the agency
 * tool's own shapes (its editor is ported whole), with the few Lumio-only
 * extras kept optional so both the editor and the list screen read them.
 */
export type AvBrand = { name: string; primary: string; secondary: string; font: string; logoRef: string | null; phone: string; address: string; cta: string; aspect?: AvAspect };
export type AvStats = { platform: string; url: string; views: number; watchPct: number; likes: number; shares: number; comments: number; updatedAt: string };

export type AvProject = {
  id: string;
  title: string;
  mode: string;
  pmProjectId: string | null;
  clientName: string;
  templateId: string | null;
  ownerUserId: string | null;
  assigneeUserId: string | null;
  status: AvStatus;
  stage: string;
  error: string;
  brief: string;
  targetSec: number;
  language: 'vi' | 'en';
  brand: AvBrand;
  currentVersion: number;
  submittedBy: string | null;
  submittedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  reviewNote: string;
  stats: AvStats | null;
  taskId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AvFootage = {
  id: string;
  projectId: string;
  idx: number;
  fileName: string;
  storagePath: string;
  mime: string;
  sizeBytes: number;
  durationMs: number;
  width: number;
  height: number;
  status: 'uploading' | 'ready' | 'failed' | 'deleted';
  sttId: string;
  sttStatus: '' | 'processing' | 'done' | 'error';
  /** rt350: what the AI saw in the footage */
  analysis: FootageAnalysis | null;
  keep: boolean;
  deleteAfter: string | null;
  createdAt: string;
  /** API-relative address (/ai-video/file?t=…) */
  url: string | null;
};

export type AvTemplate = { id: string; slug: string; industry: string; name: string; stylePrompt: string; structure: { hook?: string; body?: string; cta?: string }; captionStyle: Record<string, unknown>; pacing: { silenceMs?: number; padMs?: number }; active: boolean; updatedAt: string };
export type AvAsset = { id: string; kind: 'music' | 'sfx' | 'font' | 'broll'; title: string; storagePath: string; mime: string; sizeBytes: number; durationMs: number; industries: string[]; moods: string[]; bpm: number | null; licenseSource: string; licenseType: string; licenseUrl: string; licenseNote: string; attribution: string; status: 'uploading' | 'ready'; active: boolean; createdAt: string; uploadedBy: string | null };
export type AvVersionMeta = { version: number; source: string; note: string; parentVersion: number | null; createdBy: string | null; createdAt: string };
export type AvChat = { id: string; role: 'user' | 'assistant'; content: string; versionBefore: number | null; versionAfter: number | null; status: 'ok' | 'error'; error: string; createdBy: string | null; createdAt: string };
export type AvRender = { id: string; projectId: string; version: number; storagePath: string; sizeBytes: number; durationMs: number; renderer: string; createdBy: string | null; createdAt: string; url: string | null };

/** Signed file addresses the player needs: footage by source id, music, sound effects, logo. */
export type AvAssetUrls = { sources: Record<string, string>; music: string | null; sfx: Record<string, string>; logo: string | null; imageSources?: string[] };

/** A track in the music & sound library: the salon's own, or Lumio's shared one. */
export type AvLibItem = { id: string; kind: 'music' | 'sfx'; title: string; moods: string[]; industries: string[]; durationMs: number; licenseSource: string; licenseType: string; shared?: boolean; active?: boolean; url: string | null };
export type AvLibrary = { canEdit: boolean; canShare: boolean; items: AvLibItem[] };

/** What Ngọc remembers about this salon. */
export type AvBrainSample = { id: string; title: string; recipe: string; createdAt: string; kind?: 'video' | 'photo' | 'link' | 'text'; source?: string; knobs?: { layout?: string; type?: string; transition?: string; pace?: string; mood?: string; accent?: string; fx?: string[]; voice?: string } };
export type AvBrain = { terms: string[]; notes: string[]; samples: AvBrainSample[]; signature: string; learned: string[] };

export type AvStep = { key: string; label: string; state: 'done' | 'run' | 'wait' | 'error'; note: string };
export type AvTemplateOption = { id: string; name: string; hint: string };

export type AvDetail = {
  project: AvProject;
  users: Array<{ id: string; name: string }>;
  templateName: string;
  footage: AvFootage[];
  script: EditScript | null;
  versions: AvVersionMeta[];
  chat: AvChat[];
  renders: AvRender[];
  assets: AvAssetUrls;
  library: { music: AvLibItem[]; sfx: AvLibItem[] };
  perms: { use: boolean; manage: boolean; approve: boolean; remove: boolean; freeMotion: boolean; paidMedia: boolean };
  costParts?: Array<{ what: string; n: number; usd: number }>;
  settings: { requireApproval: boolean; maxFootageMb: number; maxFootageMin: number };
  steps: AvStep[];
  costUsd: number;
  templates: AvTemplateOption[];
  ready?: { stt: boolean; claude: boolean };
};

export type AvList = { ready: { stt: boolean; claude: boolean }; templates: AvTemplateOption[]; items: AvProject[] };
export type AvListItem = AvProject & { ownerName: string; assigneeName: string; costUsd: number };
export type AvClientOption = { id: string; name: string; clientName: string; phone: string; address: string; hasLogo: boolean; primary: string; cta: string };

/**
 * rt350: on Lumio a "ticket" is only a local handle for one upload (see
 * components/ai-video/av-upload.ts); the agency's storage fields stay for
 * the ported code and are empty.
 */
export type UploadTicketDto = { id: string; kind: 'footage' | 'render' | 'library'; tusEndpoint: string; putUrl: string; apikey: string; token: string; bucket: string; path: string; contentType: string };
