"use client";

import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const DISMISS_KEY = "celorax_pwa_install_dismissed_at";
const DISMISS_MS = 3 * 24 * 60 * 60 * 1000; // re-show after 3 days

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function canShowInstallAgain(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return true;
    return Date.now() - Number(raw) > DISMISS_MS;
  } catch {
    return true;
  }
}

export default function PwaRegister() {
  const { lang } = useLanguage();
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [showUpdate, setShowUpdate] = useState(false);
  const waitingWorker = useRef<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    // Turbopack HMR + a controlling SW causes "module factory is not available"
    // recoverable errors (stale chunk graphs). Never register in development, and
    // tear down any leftover SW from a prior production session on this origin.
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .then(() => caches.keys())
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => undefined);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferred.current = e as BeforeInstallPromptEvent;
      if (!isStandalone() && canShowInstallAgain()) {
        setShowInstall(true);
      }
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    const onInstalled = () => {
      deferred.current = null;
      setShowInstall(false);
    };
    window.addEventListener("appinstalled", onInstalled);

    let reg: ServiceWorkerRegistration | undefined;

    const trackWaiting = (registration: ServiceWorkerRegistration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingWorker.current = registration.waiting;
        setShowUpdate(true);
      }
      registration.addEventListener("updatefound", () => {
        const sw = registration.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          if (
            sw.state === "installed" &&
            navigator.serviceWorker.controller
          ) {
            waitingWorker.current = registration.waiting;
            setShowUpdate(true);
          }
        });
      });
    };

    const register = async () => {
      try {
        reg = await navigator.serviceWorker.register("/sw.js", {
          updateViaCache: "none",
        });
        trackWaiting(reg);
        void reg.update();
      } catch {
        /* ignore in unsupported contexts */
      }
    };

    if (document.readyState === "complete") void register();
    else window.addEventListener("load", () => void register());

    // After uninstall, Chrome often never fires beforeinstallprompt again.
    // Still offer a banner so the user can install via browser menu.
    const mobile =
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      window.matchMedia("(max-width: 1023px)").matches;
    const fallbackTimer = window.setTimeout(() => {
      if (
        mobile &&
        !isStandalone() &&
        canShowInstallAgain() &&
        !deferred.current
      ) {
        setShowInstall(true);
      }
    }, 2800);

    // Pull new SW when user returns to the tab / app
    const onVisible = () => {
      if (document.visibilityState === "visible") void reg?.update();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    // Controller changed after skipWaiting → hard reload for fresh CSS/JS
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );

    return () => {
      window.clearTimeout(fallbackTimer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
    };
  }, []);

  async function handleInstall() {
    const evt = deferred.current;
    if (!evt) {
      // Chrome often won't re-fire after uninstall — show manual hint
      window.alert(t(lang, "pwa.manualInstall"));
      return;
    }
    await evt.prompt();
    const choice = await evt.userChoice;
    deferred.current = null;
    setShowInstall(false);
    if (choice.outcome === "dismissed") {
      try {
        localStorage.setItem(DISMISS_KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
    }
  }

  function dismissInstall() {
    setShowInstall(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  function applyUpdate() {
    const w = waitingWorker.current;
    if (w) {
      w.postMessage({ type: "SKIP_WAITING" });
    } else {
      void caches.keys().then((keys) =>
        Promise.all(keys.map((k) => caches.delete(k))),
      ).finally(() => window.location.reload());
    }
  }

  if (!showInstall && !showUpdate) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(4.5rem,calc(env(safe-area-inset-bottom)+4rem))] z-[80] flex justify-center px-3 lg:bottom-4">
      <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border border-border-subtle bg-surface/95 px-3 py-2.5 shadow-floating backdrop-blur">
        {showUpdate ? (
          <>
            <RefreshCw size={18} className="shrink-0 text-brand-500" />
            <p className="min-w-0 flex-1 text-[12px] font-medium text-foreground">
              {t(lang, "pwa.updateReady")}
            </p>
            <button
              type="button"
              onClick={applyUpdate}
              className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-[11px] font-bold text-[#09090b]"
            >
              {t(lang, "pwa.updateNow")}
            </button>
          </>
        ) : (
          <>
            <Download size={18} className="shrink-0 text-brand-500" />
            <p className="min-w-0 flex-1 text-[12px] font-medium text-foreground">
              {t(lang, "pwa.installHint")}
            </p>
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-[11px] font-bold text-[#09090b]"
            >
              {t(lang, "pwa.install")}
            </button>
            <button
              type="button"
              onClick={dismissInstall}
              className="shrink-0 rounded-md p-1 text-muted hover:text-foreground"
              aria-label={t(lang, "pwa.dismiss")}
            >
              <X size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
