import { apiGet, apiSend } from './vertexApi';

/**
 * Strata comms campaigns and community / committee walls (API M4: apps/api/src/strata/comms), plus the caller's own
 * in-app notifications (apps/api/src/platform/notifications).
 * - Campaigns: strata.campaign.send. A test send to yourself is required before sending; any edit clears it.
 * - Walls: strata.wall.post. Members post and report; strata managers (moderators) also hide and pin.
 * - Notifications: any signed-in user, own inbox only.
 */

const seg = (id: string) => encodeURIComponent(id);

// ---- campaigns ---------------------------------------------------------------------------------------------------------

export type AudienceRole = 'owner' | 'occupier' | 'committee';
export type OwnershipType = 'owner_occupier' | 'investor' | 'company';
export type CampaignChannel = 'email' | 'sms' | 'in_app';

export interface CampaignAudience {
  schemeIds: string[];
  buildingIds?: string[];
  roles: AudienceRole[];
  ownershipTypes?: OwnershipType[];
}

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  category: 'operational' | 'statutory';
  channels: CampaignChannel[];
  audience: CampaignAudience;
  status: 'draft' | 'sent';
  testedAt: string | null;
  sentAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CampaignDetail extends Campaign {
  delivery: {
    sent: number;
    failed: number;
    optedOut: number;
    recipients: Array<{ contactId: string; name: string; status: 'sent' | 'failed' | 'opted_out'; channels: string[] }>;
  };
}

export interface CampaignPreview {
  count: number;
  sample: Array<{ contactId: string; name: string; lotLabel: string | null; schemeName: string }>;
  rendered: { subject: string; body: string } | null;
}

export interface NewCampaign {
  name: string;
  subject: string;
  body: string;
  category?: 'operational' | 'statutory';
  channels?: CampaignChannel[];
  audience: CampaignAudience;
}

export const fetchCampaigns = async () => (await apiGet<{ data: Campaign[] }>('/strata/campaigns')).data;
export const fetchCampaign = (id: string) => apiGet<CampaignDetail>(`/strata/campaigns/${seg(id)}`);
export const createCampaign = (input: NewCampaign) => apiSend<Campaign>('POST', '/strata/campaigns', input);
export const updateCampaign = (id: string, patch: Partial<NewCampaign>) => apiSend<Campaign>('PATCH', `/strata/campaigns/${seg(id)}`, patch);
export const previewCampaign = (id: string) => apiGet<CampaignPreview>(`/strata/campaigns/${seg(id)}/preview`);
export const testSendCampaign = (id: string) => apiSend<{ testedAt: string; deliveries: Array<{ channel: string; status: string }> }>('POST', `/strata/campaigns/${seg(id)}/test`);
/** 409 TEST_REQUIRED until a test send after the last edit; 409 ALREADY_SENT the second time. */
export const sendCampaign = (id: string) => apiSend<CampaignDetail>('POST', `/strata/campaigns/${seg(id)}/send`);

/** The merge fields the API accepts in a subject or body. */
export const MERGE_FIELDS = ['owner.first_name', 'lot.label', 'scheme.name', 'balance.total'] as const;

/** Merge fields used in the text that the API would refuse (UNKNOWN_MERGE_FIELD). */
export function unknownMergeFields(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) if (!(MERGE_FIELDS as readonly string[]).includes(m[1])) out.add(m[1]);
  return [...out];
}

const ROLE_TEXT: Record<AudienceRole, string> = { owner: 'Owners', occupier: 'Occupiers', committee: 'Committee' };

/** "Owners, Committee · 2 schemes". */
export function audienceText(a: CampaignAudience, schemeName?: (id: string) => string | undefined): string {
  const roles = a.roles.map((r) => ROLE_TEXT[r]).join(', ');
  const names = a.schemeIds.map((id) => schemeName?.(id)).filter((n): n is string => Boolean(n));
  const schemes = a.schemeIds.length === 1 && names.length === 1 ? names[0] : `${a.schemeIds.length} schemes`;
  return `${roles} · ${schemes}`;
}

// ---- walls -------------------------------------------------------------------------------------------------------------

export type WallKind = 'community' | 'committee';

export interface WallPost {
  id: string;
  schemeId: string;
  wall: WallKind;
  authorContactId: string;
  authorName: string;
  body: string;
  pinned: boolean;
  createdAt: string | null;
  /** Moderators only. */
  hidden?: boolean;
  reportCount?: number;
}

export interface WallList {
  data: WallPost[];
  moderator: boolean;
}

/** 404 when the caller is neither a member of the scheme nor its moderator. */
export const fetchWall = (schemeId: string, wall: WallKind) => apiGet<WallList>(`/strata/schemes/${seg(schemeId)}/wall`, { wall });
export const postToWall = (schemeId: string, wall: WallKind, body: string) => apiSend<WallPost>('POST', `/strata/schemes/${seg(schemeId)}/wall`, { wall, body });
export const reportWallPost = (postId: string, reason?: string) =>
  apiSend<{ postId: string; reports: number; hidden: boolean; alreadyReported: boolean }>('POST', `/strata/wall-posts/${seg(postId)}/report`, reason ? { reason } : {});
export const moderateWallPost = (postId: string, change: { hidden?: boolean; pinned?: boolean }) => apiSend<WallPost>('POST', `/strata/wall-posts/${seg(postId)}/moderate`, change);

// ---- my notifications --------------------------------------------------------------------------------------------------

export interface MyNotification {
  id: string;
  channel: string;
  templateKey: string;
  title: string | null;
  body: string | null;
  status: string;
  createdAt: string;
  read: boolean;
}

export const fetchMyNotifications = (opts: { unread?: boolean; limit?: number } = {}) =>
  apiGet<{ data: MyNotification[]; unread: number }>('/notifications', { unread: opts.unread ? 'true' : undefined, limit: opts.limit ? String(opts.limit) : undefined });
export const markNotificationRead = (id: string) => apiSend<unknown>('POST', `/notifications/${seg(id)}/read`);
export const markAllNotificationsRead = () => apiSend<{ updated: number }>('POST', '/notifications/read-all');
