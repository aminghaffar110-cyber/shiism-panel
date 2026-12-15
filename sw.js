// Minimal service worker so Android Chrome offers "Install app". It does not cache: bookings must always be fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
