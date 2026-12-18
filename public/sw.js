// Vendetta Music — Web Push Service Worker (Musician Agenda App)
const CACHE_NAME = 'vendetta-sw-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Push notification received in background
self.addEventListener('push', (event) => {
  let data = {
    title: '⚡ Vendetta Music',
    body: '¡Hay una actualización en la agenda de shows!',
    icon: '/icon.png',
    badge: '/icon.png',
    url: '/musicos'
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch (e) {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/icon.png',
    badge: data.badge || '/icon.png',
    vibrate: [200, 100, 200],
    tag: data.tag || 'vendetta-' + Date.now(),
    renotify: true,
    data: {
      url: data.url || '/musicos',
      dateOfArrival: Date.now(),
    },
    actions: [
      { action: 'open_agenda', title: '🎸 Ver Agenda' },
      { action: 'close', title: 'Cerrar' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// User clicked notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'close') {
    return;
  }

  const rawTargetUrl = event.notification.data?.url || '/musicos';
  const fullTargetUrl = new URL(rawTargetUrl, self.location.origin).href;
  const musiciansPrefix = new URL('/musicos/', self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(musiciansPrefix) && 'focus' in client) {
          if ('navigate' in client && client.url !== fullTargetUrl) {
            return client.navigate(fullTargetUrl).then((navigated) => (navigated ? navigated.focus() : null));
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
    })
  );
});
