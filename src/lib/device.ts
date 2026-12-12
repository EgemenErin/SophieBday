export interface DeviceCapabilities {
  isIOS: boolean;
  iosVersion: number | null;
  isAndroid: boolean;
  isInAppBrowser: boolean;
  inAppName: string | null;
  isStandalone: boolean;
  isSafari: boolean;
  supportsPush: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  const ua = navigator.userAgent || '';
  const vendor = navigator.vendor || '';

  // Detect iOS (including iPadOS desktop-class UA)
  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);
  const isIPad =
    /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIOS = isIPhoneOrIPod || isIPad;

  let iosVersion: number | null = null;
  const iosMatch = ua.match(/OS (\d+)_(\d+)/);
  if (isIOS && iosMatch) {
    iosVersion = parseFloat(`${iosMatch[1]}.${iosMatch[2]}`);
  }

  const isAndroid = /Android/i.test(ua);

  // Detect common in-app webviews (Instagram, Messenger, Facebook, TikTok, WhatsApp, Telegram, Snapchat, X, Line)
  const inAppPatterns: Array<[RegExp, string]> = [
    [/Instagram/i, 'Instagram'],
    [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook / Messenger'],
    [/Messenger/i, 'Messenger'],
    [/BytedanceWebview|musical_ly|TikTok/i, 'TikTok'],
    [/WhatsApp/i, 'WhatsApp'],
    [/Snapchat/i, 'Snapchat'],
    [/Twitter|X-Client/i, 'X (Twitter)'],
    [/LinkedInApp/i, 'LinkedIn'],
    [/Line\//i, 'LINE'],
    [/; wv\)/i, 'In-App WebView'],
  ];

  let isInAppBrowser = false;
  let inAppName: string | null = null;
  for (const [regex, label] of inAppPatterns) {
    if (regex.test(ua)) {
      isInAppBrowser = true;
      inAppName = label;
      break;
    }
  }

  // Standalone Home Screen PWA check
  const navWithStandalone = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    navWithStandalone.standalone === true;

  const isSafari =
    /Safari/i.test(ua) &&
    /Apple/i.test(vendor) &&
    !/CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua) &&
    !isInAppBrowser;

  const supportsPush =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const notificationPermission: NotificationPermission | 'unsupported' =
    'Notification' in window ? Notification.permission : 'unsupported';

  return {
    isIOS,
    iosVersion,
    isAndroid,
    isInAppBrowser,
    inAppName,
    isStandalone,
    isSafari,
    supportsPush,
    notificationPermission,
  };
}
