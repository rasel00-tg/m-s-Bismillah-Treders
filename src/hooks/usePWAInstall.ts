import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type Listener = () => void;

let listenersInitialized = false;
let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
let isInstalledGlobal = false;
const subscribers = new Set<Listener>();

function checkStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return mediaMatch || iosStandalone;
}

function checkIsIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOSUA = /iphone|ipad|ipod/.test(ua);
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isIOSUA || isIPadOS;
}

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

/**
 * Attaches global PWA install event listeners once at app boot so
 * `beforeinstallprompt` is never missed when users navigate to Settings later.
 */
export function initPWAInstallListeners(): void {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;

  isInstalledGlobal = checkStandaloneMode();

  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', (event) => {
      if (event.matches) {
        isInstalledGlobal = true;
        deferredPromptGlobal = null;
        notifySubscribers();
      }
    });
  }

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    if (!checkStandaloneMode()) {
      deferredPromptGlobal = event as BeforeInstallPromptEvent;
      notifySubscribers();
    }
  });

  window.addEventListener('appinstalled', () => {
    isInstalledGlobal = true;
    deferredPromptGlobal = null;
    notifySubscribers();
  });
}

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    initPWAInstallListeners();
    setIsIOS(checkIsIOS());

    const handleChange = () => setTick((t) => t + 1);
    subscribers.add(handleChange);
    // Sync standalone status right away on mount
    if (checkStandaloneMode() && !isInstalledGlobal) {
      isInstalledGlobal = true;
      deferredPromptGlobal = null;
      handleChange();
    }
    return () => {
      subscribers.delete(handleChange);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const promptEvent = deferredPromptGlobal;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      deferredPromptGlobal = null;
      if (outcome === 'accepted') {
        isInstalledGlobal = true;
        notifySubscribers();
        return true;
      }
      notifySubscribers();
      return false;
    } catch {
      deferredPromptGlobal = null;
      notifySubscribers();
      return false;
    }
  };

  const isInstalled = isInstalledGlobal || checkStandaloneMode();

  return {
    isInstallable: !isInstalled && Boolean(deferredPromptGlobal),
    isInstalled,
    isIOS: !isInstalled && isIOS,
    install,
  };
}
