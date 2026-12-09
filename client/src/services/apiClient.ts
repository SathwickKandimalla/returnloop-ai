import type { AppMode } from '../context/AppModeContext';
import type {
  AgentStatusSummary,
  DashboardSummary,
  ItemRecord,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  VerificationRecord,
  WorkflowEventRecord
} from '../types/api';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function apiFetch<T>(
  url: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(apiUrl(url), { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) {
        message = Array.isArray(errBody.details)
          ? `${errBody.error}: ${errBody.details.join(', ')}`
          : errBody.error;
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

function basePrefix(mode: AppMode) {
  return mode === 'demo' ? '/api/demo' : '/api';
}

export const apiClient = {
  getSummary(mode: AppMode, token?: string | null) {
    const path = mode === 'demo' ? '/api/demo/summary' : '/api/dashboard/summary';
    return apiFetch<DashboardSummary>(path, { token });
  },

  listItems(mode: AppMode, token?: string | null) {
    return apiFetch<{ items: ItemRecord[] }>(`${basePrefix(mode)}/items`, { token });
  },

  getItemDetail(mode: AppMode, id: string, token?: string | null) {
    return apiFetch<{
      item: ItemRecord;
      candidates: MatchRecord[];
      rejected: MatchRecord[];
    }>(`${basePrefix(mode)}/items/${id}`, { token });
  },

  async fetchProtectedImageUrl(
    mode: AppMode,
    itemId: string,
    token?: string | null
  ): Promise<string | null> {
    const headers: Record<string, string> = {};
    if (token && mode === 'workspace') {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(apiUrl(`${basePrefix(mode)}/items/${itemId}/image`), { headers });
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  createItem(
    mode: AppMode,
    formData: FormData,
    token?: string | null,
    idempotencyKey?: string
  ) {
    const headers: Record<string, string> = {};
    if (idempotencyKey) headers['x-idempotency-key'] = idempotencyKey;
    return apiFetch<{
      item: ItemRecord;
      candidates: MatchRecord[];
      rejected: MatchRecord[];
      duplicateSkipped?: boolean;
    }>(`${basePrefix(mode)}/items`, {
      method: 'POST',
      body: formData,
      headers,
      token
    });
  },

  correctItemAttributes(
    mode: AppMode,
    itemId: string,
    payload: {
      category?: string;
      primaryColors?: string[];
      brandOrText?: string;
      material?: string;
      condition?: string;
      distinctiveMarks?: string[];
    },
    token?: string | null
  ) {
    return apiFetch<{
      item: ItemRecord;
      candidates: MatchRecord[];
      rejected: MatchRecord[];
    }>(`${basePrefix(mode)}/items/${itemId}/attributes`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
      token
    });
  },

  listMatches(mode: AppMode, token?: string | null) {
    return apiFetch<{ candidates: MatchRecord[]; rejected: MatchRecord[] }>(
      `${basePrefix(mode)}/matches`,
      { token }
    );
  },

  listVerifications(mode: AppMode, token?: string | null) {
    return apiFetch<{ verifications: VerificationRecord[] }>(
      `${basePrefix(mode)}/verifications`,
      { token }
    );
  },

  startVerification(mode: AppMode, matchId: string, token?: string | null) {
    return apiFetch<{ verification: VerificationRecord }>(
      `${basePrefix(mode)}/verifications/start`,
      {
        method: 'POST',
        body: JSON.stringify({ matchId }),
        token
      }
    );
  },

  submitVerification(
    mode: AppMode,
    verificationId: string,
    answers: Record<string, string>,
    token?: string | null
  ) {
    return apiFetch<{ verification: VerificationRecord; recovery?: RecoveryRecord }>(
      `${basePrefix(mode)}/verifications/${verificationId}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
        token
      }
    );
  },

  reviewVerification(
    mode: AppMode,
    verificationId: string,
    approved: boolean,
    note: string,
    token?: string | null
  ) {
    return apiFetch<{ verification: VerificationRecord; recovery?: RecoveryRecord }>(
      `${basePrefix(mode)}/verifications/${verificationId}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ approved, note }),
        token
      }
    );
  },

  listRecoveries(mode: AppMode, token?: string | null) {
    return apiFetch<{ recoveries: RecoveryRecord[] }>(`${basePrefix(mode)}/recoveries`, {
      token
    });
  },

  scheduleRecovery(
    mode: AppMode,
    recoveryId: string,
    payload: { meetingLocation: string; meetingTime: string; handoverNotes?: string },
    token?: string | null
  ) {
    return apiFetch<{ recovery: RecoveryRecord }>(
      `${basePrefix(mode)}/recoveries/${recoveryId}/schedule`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        token
      }
    );
  },

  confirmRecovery(
    mode: AppMode,
    recoveryId: string,
    roleOverride?: 'owner' | 'finder',
    token?: string | null
  ) {
    return apiFetch<{ recovery: RecoveryRecord; completed: boolean }>(
      `${basePrefix(mode)}/recoveries/${recoveryId}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify(roleOverride ? { roleOverride } : {}),
        token
      }
    );
  },

  listNotifications(mode: AppMode, token?: string | null) {
    return apiFetch<{ notifications: NotificationRecord[] }>(
      `${basePrefix(mode)}/notifications`,
      { token }
    );
  },

  markNotificationRead(mode: AppMode, id: string, token?: string | null) {
    return apiFetch<{ ok: boolean }>(`${basePrefix(mode)}/notifications/${id}/read`, {
      method: 'PATCH',
      token
    });
  },

  getAgentActivity(mode: AppMode, token?: string | null) {
    return apiFetch<{
      summaries: AgentStatusSummary[];
      events: WorkflowEventRecord[];
    }>(`${basePrefix(mode)}/agents/activity`, { token });
  }
};

