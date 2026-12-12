export const EDGE_FUNCTION_URL =
  import.meta.env.VITE_EDGE_FUNCTION_URL ||
  'https://kcrrfwmtvjsuxktjvuxj.supabase.co/functions/v1/alert-rcb';

export const FALLBACK_VAPID_PUBLIC_KEY =
  'BO8jKGA0_g-pt_Flig_jO7SwIdAGf2_7tsT6hBooPAyjhNyxXMgLS18rcsBYLFWuWkphTfSEFJuI8tJMEPigZR4';

export interface SenderStatusResponse {
  authorized: boolean;
  subscriberCount: number;
  cooldownRemainingSeconds: number;
  lastSend: {
    created_at: string;
    kind: 'preset' | 'custom';
    title: string;
    body: string;
    delivered_count: number;
  } | null;
  error?: string;
}

export interface SendAlertResponse {
  ok: boolean;
  kind: 'preset' | 'custom';
  title: string;
  body: string;
  targetedCount: number;
  deliveredCount: number;
  removedExpiredCount: number;
  failedCount: number;
  cooldownSeconds: number;
  sentAt: string;
  error?: string;
  retryAfterSeconds?: number;
}

async function callApi<T>(payload: Record<string, unknown>, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['x-sender-token'] = token;
  }

  const res = await fetch(EDGE_FUNCTION_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`) as Error & {
      status?: number;
      retryAfterSeconds?: number;
      expired?: boolean;
    };
    err.status = res.status;
    err.retryAfterSeconds = data.retryAfterSeconds;
    err.expired = data.expired;
    throw err;
  }
  return data as T;
}

export async function fetchVapidPublicKey(): Promise<string> {
  try {
    const data = await callApi<{ vapidPublicKey: string }>({ action: 'config' });
    return data.vapidPublicKey || FALLBACK_VAPID_PUBLIC_KEY;
  } catch {
    return FALLBACK_VAPID_PUBLIC_KEY;
  }
}

export async function saveSubscription(subscription: PushSubscriptionJSON) {
  return callApi<{ ok: boolean; subscribed: boolean }>({
    action: 'subscribe',
    subscription,
    userAgent: navigator.userAgent,
  });
}

export async function checkSubscriptionOnServer(endpoint: string) {
  return callApi<{ subscribed: boolean }>({
    action: 'check-subscription',
    endpoint,
  });
}

export async function deleteSubscription(endpoint: string) {
  return callApi<{ ok: boolean; subscribed: boolean }>({
    action: 'unsubscribe',
    endpoint,
  });
}

export async function sendSelfTestNotification(subscription: PushSubscriptionJSON) {
  return callApi<{ ok: boolean }>({
    action: 'test-self',
    subscription,
  });
}

export async function fetchSenderStatus(token: string) {
  return callApi<SenderStatusResponse>(
    {
      action: 'sender-status',
      token,
    },
    token
  );
}

export async function dispatchAlert(
  token: string,
  kind: 'preset' | 'custom',
  message?: string
) {
  return callApi<SendAlertResponse>(
    {
      action: 'send',
      token,
      kind,
      message,
    },
    token
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
