import type { Lang } from "@/lib/i18n/register";

export type BlogLocale = "fa" | "en" | "ar" | "ru";

export type BlogPost = {
  slug: string;
  category: "news" | "product" | "market";
  publishedAt: string;
  title: Record<BlogLocale, string>;
  excerpt: Record<BlogLocale, string>;
  body: Record<BlogLocale, string[]>;
};

function blogLocale(lang: Lang): BlogLocale {
  if (lang === "fa" || lang === "ar" || lang === "ru") return lang;
  return "en";
}

export function blogText(
  field: Record<BlogLocale, string>,
  lang: Lang,
): string {
  return field[blogLocale(lang)];
}

export function blogParagraphs(
  field: Record<BlogLocale, string[]>,
  lang: Lang,
): string[] {
  return field[blogLocale(lang)];
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "celorax-staking-launch",
    category: "product",
    publishedAt: "2026-08-01",
    title: {
      fa: "راه‌اندازی استیکینگ CELORAX",
      en: "CELORAX Staking is live",
      ar: "إطلاق تخزين CELORAX",
      ru: "Стейкинг CELORAX запущен",
    },
    excerpt: {
      fa: "استیکینگ آف‌چین و آن‌چین (Lido) با تقسیم سود شبکه بین کاربر و پلتفرم.",
      en: "Off-chain and on-chain (Lido) staking with network yield shared between users and the platform.",
      ar: "تخزين خارج السلسلة وعلى السلسلة (Lido) مع تقاسم عائد الشبكة.",
      ru: "Офчейн и ончейн (Lido) стейкинг с разделением доходности сети.",
    },
    body: {
      fa: [
        "از امروز می‌توانید USDT را به‌صورت انعطاف‌پذیر استیک کنید یا ETH را از مسیر Lido به شبکه وصل کنید.",
        "در محصولات آن‌چین، پاداش از شبکه می‌آید و کارمزد پلتفرم از همان پاداش کسر می‌شود — نه از جیب خالی.",
        "مسیر Stake / Claim / Unstake در منوی استیکینگ در دسترس است.",
      ],
      en: [
        "You can now stake USDT flexibly, or connect ETH to the network via Lido.",
        "For on-chain products, rewards come from the network and the platform fee is taken from that yield — not invented out of thin air.",
        "Stake, claim, and unstake are available under Staking in the main menu.",
      ],
      ar: [
        "يمكنك الآن تخزين USDT بمرونة أو ربط ETH بالشبكة عبر Lido.",
        "في المنتجات على السلسلة تأتي المكافآت من الشبكة وتُخصم رسوم المنصة منها.",
        "التخزين والمطالبة وإلغاء التخزين متاحة من قائمة Staking.",
      ],
      ru: [
        "Теперь можно гибко стейкать USDT или подключать ETH к сети через Lido.",
        "В ончейн-продуктах награды приходят из сети, комиссия платформы берётся из этого дохода.",
        "Стейк, клейм и анстейк доступны в разделе Staking.",
      ],
    },
  },
  {
    slug: "partner-program-open",
    category: "news",
    publishedAt: "2026-07-20",
    title: {
      fa: "برنامه پارتنر و بروکر باز شد",
      en: "Partner & broker program is open",
      ar: "افتتاح برنامج الشركاء والوسطاء",
      ru: "Открыта партнёрская и брокерская программа",
    },
    excerpt: {
      fa: "اگر صرافی، بروکر یا ارائه‌دهنده نقدینگی هستید، با CELORAX همکاری کنید.",
      en: "Exchanges, brokers, and liquidity providers can partner with CELORAX.",
      ar: "يمكن للبورصات والوسطاء ومزودي السيولة الشراكة مع CELORAX.",
      ru: "Биржи, брокеры и поставщики ликвидности могут сотрудничать с CELORAX.",
    },
    body: {
      fa: [
        "برنامه Become a Broker برای تیم‌هایی است که می‌خواهند کاربران خود را روی زیرساخت CELORAX بیاورند.",
        "شامل API معاملاتی، وایت‌لیبل محدود، و مدل درآمد اشتراکی است.",
        "برای شروع به صفحه Partners بروید یا به partners@celorax.com ایمیل بزنید.",
      ],
      en: [
        "Become a Broker is for teams that want to bring their users onto the CELORAX stack.",
        "It includes trading APIs, limited white-label options, and a revenue-share model.",
        "Start on the Partners page or email partners@celorax.com.",
      ],
      ar: [
        "برنامج Become a Broker مخصص للفرق التي تريد جلب مستخدميها إلى بنية CELORAX.",
        "يشمل واجهات تداول وخيارات White-label محدودة ونموذج مشاركة الإيرادات.",
        "ابدأ من صفحة Partners أو راسل partners@celorax.com.",
      ],
      ru: [
        "Become a Broker — для команд, которые хотят привести пользователей на инфраструктуру CELORAX.",
        "Включает торговые API, ограниченный white-label и модель revenue share.",
        "Начните со страницы Partners или напишите на partners@celorax.com.",
      ],
    },
  },
  {
    slug: "api-trading-access",
    category: "product",
    publishedAt: "2026-07-05",
    title: {
      fa: "دسترسی API برای تریدرها و پارتنرها",
      en: "API access for traders and partners",
      ar: "وصول API للمتداولين والشركاء",
      ru: "Доступ к API для трейдеров и партнёров",
    },
    excerpt: {
      fa: "مستندات REST برای بازار، حساب و سفارش — مناسب ربات و یکپارچه‌سازی.",
      en: "REST docs for market, account, and orders — built for bots and integrations.",
      ar: "وثائق REST للسوق والحساب والأوامر — للبوتات والتكامل.",
      ru: "REST-документация рынка, аккаунта и ордеров — для ботов и интеграций.",
    },
    body: {
      fa: [
        "صفحه Developers خلاصه endpointهای عمومی و احراز هویت Bearer را توضیح می‌دهد.",
        "برای کلید API اختصاصی پارتنر، از فرم Become a Broker درخواست دهید.",
        "Swagger بک‌اند روی /api/docs در محیط توسعه در دسترس است.",
      ],
      en: [
        "The Developers page summarizes public endpoints and Bearer auth.",
        "For dedicated partner API keys, apply via Become a Broker.",
        "Backend Swagger is available at /api/docs in development.",
      ],
      ar: [
        "تلخّص صفحة Developers نقاط النهاية العامة ومصادقة Bearer.",
        "لمفاتيح API الخاصة بالشركاء قدّم عبر Become a Broker.",
        "Swagger متاح على /api/docs في بيئة التطوير.",
      ],
      ru: [
        "Страница Developers кратко описывает публичные эндпоинты и Bearer-авторизацию.",
        "Для партнёрских API-ключей подайте заявку через Become a Broker.",
        "Swagger бэкенда доступен на /api/docs в разработке.",
      ],
    },
  },
];

export function getPost(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((p) => p.slug === slug);
}

export function listPosts(): BlogPost[] {
  return [...BLOG_POSTS].sort((a, b) =>
    a.publishedAt < b.publishedAt ? 1 : -1,
  );
}
