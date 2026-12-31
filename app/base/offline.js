// Lets the app open without a connection after the first visit (sw.js). Browsers allow it on https and on this computer.
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register(new URL('../../sw.js', document.currentScript.src)).catch(() => { /* it works the same, with a connection */ });
