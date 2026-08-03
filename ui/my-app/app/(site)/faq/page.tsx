import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FAQ — CELORAX",
  description: "Frequently asked questions about the CELORAX trading desk.",
};

const FAQS: { q: string; a: string }[] = [
  {
    q: "What is CELORAX?",
    a: "CELORAX is a Bitcoin signal desk focused on clear trade setups and disciplined risk management.",
  },
  {
    q: "How do deposits work?",
    a: "Open Wallet, choose an account, then follow the deposit address instructions for your network.",
  },
  {
    q: "Where can I get support?",
    a: "Use the in-app support options after login, or email info@celorax.com.",
  },
];

export default function FaqPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        FAQ
      </h1>
      <p className="mt-2 text-sm text-muted">
        Common questions about the CELORAX desk.
      </p>
      <ul className="mt-8 space-y-6">
        {FAQS.map((item) => (
          <li key={item.q} className="border-b border-border pb-6 last:border-0">
            <h2 className="text-sm font-medium text-foreground">{item.q}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{item.a}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
