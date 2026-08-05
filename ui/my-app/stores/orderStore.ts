"use client";

import { create } from "zustand";

type OrderState = {
  side: "long" | "short";
  sizeMode: "margin" | "qty";
  marginStr: string;
  qtyStr: string;
  slStr: string;
  tpStr: string;
  busy: boolean;
  err: string | null;
  ok: string | null;
  setSide: (side: "long" | "short") => void;
  setSizeMode: (mode: "margin" | "qty") => void;
  setMarginStr: (v: string) => void;
  setQtyStr: (v: string) => void;
  setSlStr: (v: string) => void;
  setTpStr: (v: string) => void;
  setBusy: (v: boolean) => void;
  setErr: (v: string | null) => void;
  setOk: (v: string | null) => void;
  clearFeedback: () => void;
  resetTicket: () => void;
  hydrate: (
    partial: Partial<
      Pick<
        OrderState,
        | "side"
        | "sizeMode"
        | "marginStr"
        | "qtyStr"
        | "slStr"
        | "tpStr"
        | "busy"
        | "err"
        | "ok"
      >
    >,
  ) => void;
};

export const useOrderStore = create<OrderState>((set) => ({
  side: "long",
  sizeMode: "margin",
  marginStr: "",
  qtyStr: "",
  slStr: "",
  tpStr: "",
  busy: false,
  err: null,
  ok: null,
  setSide: (side) => set({ side }),
  setSizeMode: (sizeMode) => set({ sizeMode }),
  setMarginStr: (marginStr) => set({ marginStr }),
  setQtyStr: (qtyStr) => set({ qtyStr }),
  setSlStr: (slStr) => set({ slStr }),
  setTpStr: (tpStr) => set({ tpStr }),
  setBusy: (busy) => set({ busy }),
  setErr: (err) => set({ err }),
  setOk: (ok) => set({ ok }),
  clearFeedback: () => set({ err: null, ok: null }),
  resetTicket: () =>
    set({
      marginStr: "",
      qtyStr: "",
      slStr: "",
      tpStr: "",
    }),
  hydrate: (partial) => set(partial),
}));
