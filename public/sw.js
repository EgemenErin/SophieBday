/* ALERT RCB Service Worker */
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: '☢️ ALERT RCB',
    body: 'Sophie is bored! Be cautious and dont leave your house! ☢️',
    url: '/join',
    tag: 'alert-rcb-' + Date.now(),
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...parsed,
      };
    } catch (_err) {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  const options = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: payload.tag || 'alert-rcb-dispatch',
    renotify: true,
    requireInteraction: true,
    vibrate: [240, 100, 240, 100, 480],
    data: {
      url: payload.url || '/join',
      sentAt: payload.sentAt || new Date().toISOString(),
    },
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || '☢️ ALERT RCB', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/join';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
