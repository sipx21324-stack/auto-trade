"use client";

import { useCallback } from "react";
import { useToast, type ToastTone } from "@/components/Toast";
import {
  useNotifications,
  type NotificationCategory,
  type NotificationTone,
} from "@/lib/notifications";

type AlertOpts = {
  title?: string;
  href?: string;
  category?: NotificationCategory;
  /** Skip navbar inbox */
  toastOnly?: boolean;
  /** Skip floating toast */
  inboxOnly?: boolean;
};

function asNotifTone(tone: ToastTone): NotificationTone {
  if (tone === "loading") return "info";
  return tone;
}

/**
 * Toast (top-center) + navbar notification inbox in one call.
 */
export function useAppAlert() {
  const { toast } = useToast();
  const { push } = useNotifications();

  return useCallback(
    (message: string, tone: ToastTone = "info", opts: AlertOpts = {}) => {
      const title =
        opts.title ??
        (tone === "error"
          ? "Error"
          : tone === "success"
            ? "Success"
            : tone === "warning"
              ? "Warning"
              : "Notice");

      if (!opts.inboxOnly) {
        toast(message, tone);
      }
      if (!opts.toastOnly && tone !== "loading") {
        push({
          title,
          message,
          href: opts.href,
          tone: asNotifTone(tone),
          category: opts.category ?? "system",
        });
      }
    },
    [toast, push],
  );
}
