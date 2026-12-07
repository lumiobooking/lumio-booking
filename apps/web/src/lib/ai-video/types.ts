import type { AvAspect, AvStatus, EditScript } from '@/lib/ai-video/script';

/**
 * What the API's /ai-video routes send the video desk (rt339). Same shapes
 * as the agency tool's AI Video, so the ported drawing engine reads them
 * unchanged; fields Lumio does not use are always empty.
 */
export type AvBrand = { name: string; primary: string; secondary: string; font: string; logoRef: string | null; phone: string; address: string; cta: string; aspect?: AvAspect };

export type AvProject = {
  id: string;
  title: string;
  mode: string;
  templateId: string | null;
  ownerUserId: string | null;
  status: AvStatus;
  stage: string;
  error: string;
  brief: string;
  targetSec: number;
  language: 'vi' | 'en';
  brand: AvBrand;
  currentVersion: number;
  taskId: string | null;
  /** rt342: numbers after posting */
  stats?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

export type AvFootage = {
  id: string;
  projectId: string;
  idx: number;
  fileName: string;
  mime: string;
  sizeBytes: number;
  durationMs: number;
  width: number;
  height: number;
  status: 'ready' | 'deleted';
  sttStatus: '' | 'processing' | 'done' | 'error';
  createdAt: string;
  /** API-relative address (/ai-video/file?t=…), see fileUrl() */
  url: string | null;
};

export type AvVersionMeta = { version: number; source: string; note: string; parentVersion: number | null; createdBy: string | null; createdAt: string };
export type AvChat = { id: string; role: 'user' | 'assistant'; content: string; versionBefore: number | null; versionAfter: number | null; status: 'ok' | 'error'; error: string; createdBy: string | null; createdAt: string };
export type AvRender = { id: string; version: number; sizeBytes: number; durationMs: number; createdAt: string; url: string };

/** Signed file addresses the player needs: footage by source id, music, sound effects, logo. */
export type AvAssetUrls = { sources: Record<string, string>; music: string | null; sfx: Record<string, string>; logo: string | null; imageSources?: string[] };

/** A track in the music & sound library (rt340): the salon's own, or Lumio's shared one. */
export type AvLibItem = { id: string; kind: 'music' | 'sfx'; title: string; moods: string[]; industries: string[]; durationMs: number; licenseSource: string; licenseType: string; shared: boolean; active: boolean; url: string | null };
export type AvLibrary = { canEdit: boolean; canShare: boolean; items: AvLibItem[] };

/** What Ngọc remembers about this salon (rt340). */
export type AvBrainSample = { id: string; title: string; recipe: string; createdAt: string };
export type AvBrain = { terms: string[]; notes: string[]; samples: AvBrainSample[]; signature: string; learned: string[] };

export type AvStep = { key: string; label: string; state: 'done' | 'run' | 'wait' | 'error'; note: string };
export type AvTemplateOption = { id: string; name: string; hint: string };

export type AvDetail = {
  project: AvProject;
  templateName: string;
  footage: AvFootage[];
  script: EditScript | null;
  versions: AvVersionMeta[];
  chat: AvChat[];
  renders: AvRender[];
  assets: AvAssetUrls;
  library: { music: AvLibItem[]; sfx: AvLibItem[] };
  perms: { manage: boolean; approve: boolean; remove: boolean };
  settings: { maxFootageMb: number; maxFootageMin: number };
  steps: AvStep[];
  costUsd: number;
  templates: AvTemplateOption[];
  ready: { stt: boolean; claude: boolean };
};

export type AvList = { ready: { stt: boolean; claude: boolean }; templates: AvTemplateOption[]; items: AvProject[] };
