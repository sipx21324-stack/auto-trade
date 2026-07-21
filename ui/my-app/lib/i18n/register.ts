export type Lang = "fa" | "ar" | "ru";

export const langMeta: Record<Lang, { label: string; dir: "rtl" | "ltr"; flag: string }> = {
  fa: { label: "فارسی", dir: "rtl", flag: "🇮🇷" },
  ar: { label: "العربية", dir: "rtl", flag: "🇸🇦" },
  ru: { label: "Русский", dir: "ltr", flag: "🇷🇺" },
};

const translations: Record<Lang, Record<string, string>> = {
  fa: {
    // Step 1
    "step1.title": "حساب خود را بسازید",
    "step1.subtitle": "به AutoTrade بپیوندید و معاملات خودکار را شروع کنید.",
    "step1.name": "نام کامل",
    "step1.namePlaceholder": "علی محمدی",
    "step1.email": "ایمیل",
    "step1.emailPlaceholder": "you@example.com",
    "step1.emailError": "لطفاً یک آدرس ایمیل معتبر وارد کنید.",
    "step1.password": "رمز عبور",
    "step1.submit": "ساخت حساب",
    "step1.submitting": "در حال ارسال کد تأیید…",
    "step1.footer": "قبلاً حساب دارید؟",
    "step1.footerLink": "ورود",

    // Step 2
    "step2.title": "ایمیل خود را تأیید کنید",
    "step2.subtitlePrefix": "کد ۶ رقمی به",
    "step2.subtitleSuffix": "ارسال شد.",
    "step2.verify": "تأیید و ساخت حساب",
    "step2.verifying": "در حال تأیید…",
    "step2.preferLink": "ترجیح می‌دهید از لینک استفاده کنید؟ ایمیل را باز کنید و روی",
    "step2.verifyWithLink": "تأیید با لینک",
    "step2.preferLinkSuffix": "کلیک کنید — به صورت خودکار وارد می‌شوید.",
    "step2.footer": "قبلاً تأیید شده؟",
    "step2.footerLink": "ورود",

    // Common
    "app.name": "AutoTrade",
    "lang.label": "زبان",

    // Navbar
    "nav.dashboard": "داشبورد",
    "nav.history": "تاریخچه",
    "nav.faq": "سوالات متداول",
    "nav.signin": "ورود",
    "nav.getstarted": "شروع کنید",

    // Dashboard
    "dash.notSignedIn": "شما وارد نشده‌اید.",
    "dash.signinHint": "برای پیگیری استراتژی‌های خودکار خود وارد شوید.",
    "dash.signin": "ورود",
    "dash.createAccount": "ساخت حساب",
    "dash.copyright": "© {year} Auto Trade",

    // Errors & success
    "err.allFieldsRequired": "همه فیلدها الزامی هستند.",
    "err.invalidEmail": "لطفاً یک آدرس ایمیل معتبر وارد کنید.",
    "err.shortPassword": "رمز عبور باید حداقل ۶ کاراکتر باشد.",
    "err.emailSendFailed": "ارسال ایمیل تأیید ناموفق بود. لطفاً آدرس ایمیل خود را بررسی کنید و دوباره تلاش کنید.",
    "err.enterCode": "کد ۶ رقمی ایمیل خود را وارد کنید.",
    "err.invalidCode": "کد نامعتبر یا منقضی شده است. لطفاً ایمیل جدید درخواست دهید.",
    "err.codeExpired": "این کد منقضی شده است. لطفاً دوباره ثبت‌نام کنید.",
    "err.generic": "خطایی رخ داده است. لطفاً دوباره تلاش کنید.",
    "success.codeSent": "کد تأیید ۶ رقمی به ایمیل شما ارسال شد. آن را در زیر وارد کنید یا روی لینک ایمیل کلیک کنید.",

    // Login
    "login.title": "خوش آمدید",
    "login.subtitle": "به حساب AutoTrade خود وارد شوید.",
    "login.email": "ایمیل",
    "login.emailPlaceholder": "you@example.com",
    "login.password": "رمز عبور",
    "login.forgotPassword": "رمز عبور را فراموش کرده‌اید؟",
    "login.submit": "ورود",
    "login.submitting": "در حال ورود…",
    "login.footer": "حساب ندارید؟",
    "login.footerLink": "ثبت‌نام",
    "err.emailPasswordRequired": "ایمیل و رمز عبور الزامی هستند.",
    "err.serverUnreachable": "سرور در دسترس نیست. لطفاً دوباره تلاش کنید.",
    "err.invalidCredentials": "ایمیل یا رمز عبور نامعتبر است.",
  },
  ar: {
    // Step 1
    "step1.title": "أنشئ حسابك",
    "step1.subtitle": "انضم إلى AutoTrade وابدأ التداول التلقائي.",
    "step1.name": "الاسم الكامل",
    "step1.namePlaceholder": "أحمد محمد",
    "step1.email": "البريد الإلكتروني",
    "step1.emailPlaceholder": "you@example.com",
    "step1.emailError": "يرجى إدخال عنوان بريد إلكتروني صالح.",
    "step1.password": "كلمة المرور",
    "step1.submit": "إنشاء الحساب",
    "step1.submitting": "جاري إرسال رمز التحقق…",
    "step1.footer": "لديك حساب بالفعل؟",
    "step1.footerLink": "تسجيل الدخول",

    // Step 2
    "step2.title": "تحقق من بريدك الإلكتروني",
    "step2.subtitlePrefix": "تم إرسال رمز مكون من 6 أرقام إلى",
    "step2.subtitleSuffix": "",
    "step2.verify": "تحقق وإنشاء الحساب",
    "step2.verifying": "جاري التحقق…",
    "step2.preferLink": "تفضل استخدام الرابط؟ افتح البريد الإلكتروني وانقر على",
    "step2.verifyWithLink": "التحقق عبر الرابط",
    "step2.preferLinkSuffix": "— سيتم تسجيل الدخول تلقائيًا.",
    "step2.footer": "تم التحقق بالفعل؟",
    "step2.footerLink": "تسجيل الدخول",

    // Common
    "app.name": "AutoTrade",
    "lang.label": "اللغة",

    // Navbar
    "nav.dashboard": "لوحة التحكم",
    "nav.history": "التاريخ",
    "nav.faq": "الأسئلة الشائعة",
    "nav.signin": "تسجيل الدخول",
    "nav.getstarted": "ابدأ الآن",

    // Dashboard
    "dash.notSignedIn": "لم تسجل الدخول.",
    "dash.signinHint": "سجل الدخول لتتبع استراتيجياتك التلقائية.",
    "dash.signin": "تسجيل الدخول",
    "dash.createAccount": "إنشاء حساب",
    "dash.copyright": "© {year} Auto Trade",

    // Errors & success
    "err.allFieldsRequired": "جميع الحقول مطلوبة.",
    "err.invalidEmail": "يرجى إدخال عنوان بريد إلكتروني صالح.",
    "err.shortPassword": "يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.",
    "err.emailSendFailed": "فشل إرسال بريد التحقق. يرجى التحقق من عنوان بريدك الإلكتروني والمحاولة مرة أخرى.",
    "err.enterCode": "أدخل الرمز المكون من 6 أرقام من بريدك الإلكتروني.",
    "err.invalidCode": "رمز غير صالح أو منتهي الصلاحية. يرجى طلب بريد إلكتروني جديد.",
    "err.codeExpired": "انتهت صلاحية هذا الرمز. يرجى التسجيل مرة أخرى.",
    "err.generic": "حدث خطأ. يرجى المحاولة مرة أخرى.",
    "success.codeSent": "تم إرسال رمز التحقق المكون من 6 أرقام إلى بريدك الإلكتروني. أدخله أدناه أو انقر على الرابط في البريد الإلكتروني.",

    // Login
    "login.title": "مرحبًا بعودتك",
    "login.subtitle": "سجّل الدخول إلى حساب AutoTrade الخاص بك.",
    "login.email": "البريد الإلكتروني",
    "login.emailPlaceholder": "you@example.com",
    "login.password": "كلمة المرور",
    "login.forgotPassword": "نسيت كلمة المرور؟",
    "login.submit": "تسجيل الدخول",
    "login.submitting": "جاري تسجيل الدخول…",
    "login.footer": "ليس لديك حساب؟",
    "login.footerLink": "إنشاء حساب",
    "err.emailPasswordRequired": "البريد الإلكتروني وكلمة المرور مطلوبان.",
    "err.serverUnreachable": "لا يمكن الوصول إلى الخادم. يرجى المحاولة مرة أخرى.",
    "err.invalidCredentials": "بيانات الاعتماد غير صالحة.",
  },
  ru: {
    // Step 1
    "step1.title": "Создайте аккаунт",
    "step1.subtitle": "Присоединяйтесь к AutoTrade и начните автоматическую торговлю.",
    "step1.name": "Полное имя",
    "step1.namePlaceholder": "Иван Иванов",
    "step1.email": "Электронная почта",
    "step1.emailPlaceholder": "you@example.com",
    "step1.emailError": "Пожалуйста, введите действительный адрес электронной почты.",
    "step1.password": "Пароль",
    "step1.submit": "Создать аккаунт",
    "step1.submitting": "Отправка кода подтверждения…",
    "step1.footer": "Уже есть аккаунт?",
    "step1.footerLink": "Войти",

    // Step 2
    "step2.title": "Подтвердите email",
    "step2.subtitlePrefix": "Мы отправили 6-значный код на",
    "step2.subtitleSuffix": "",
    "step2.verify": "Подтвердить и создать аккаунт",
    "step2.verifying": "Подтверждение…",
    "step2.preferLink": "Предпочитаете ссылку? Откройте письмо и нажмите",
    "step2.verifyWithLink": "Подтвердить по ссылке",
    "step2.preferLinkSuffix": "— вход произойдёт автоматически.",
    "step2.footer": "Уже подтвердили?",
    "step2.footerLink": "Войти",

    // Common
    "app.name": "AutoTrade",
    "lang.label": "Язык",

    // Navbar
    "nav.dashboard": "Панель",
    "nav.history": "История",
    "nav.faq": "Частые вопросы",
    "nav.signin": "Войти",
    "nav.getstarted": "Начать",

    // Dashboard
    "dash.notSignedIn": "Вы не авторизованы.",
    "dash.signinHint": "Войдите, чтобы отслеживать свои автоматические стратегии.",
    "dash.signin": "Войти",
    "dash.createAccount": "Создать аккаунт",
    "dash.copyright": "© {year} Auto Trade",

    // Errors & success
    "err.allFieldsRequired": "Все поля обязательны для заполнения.",
    "err.invalidEmail": "Пожалуйста, введите действительный адрес электронной почты.",
    "err.shortPassword": "Пароль должен содержать не менее 6 символов.",
    "err.emailSendFailed": "Не удалось отправить письмо для подтверждения. Проверьте адрес электронной почты и попробуйте снова.",
    "err.enterCode": "Введите 6-значный код из вашего письма.",
    "err.invalidCode": "Недействительный или истёкший код. Пожалуйста, запросите новое письмо.",
    "err.codeExpired": "Срок действия кода истёк. Пожалуйста, зарегистрируйтесь снова.",
    "err.generic": "Произошла ошибка. Пожалуйста, попробуйте снова.",
    "success.codeSent": "Мы отправили 6-значный код подтверждения на вашу почту. Введите его ниже или нажмите на ссылку в письме.",

    // Login
    "login.title": "С возвращением",
    "login.subtitle": "Войдите в свой аккаунт AutoTrade.",
    "login.email": "Электронная почта",
    "login.emailPlaceholder": "you@example.com",
    "login.password": "Пароль",
    "login.forgotPassword": "Забыли пароль?",
    "login.submit": "Войти",
    "login.submitting": "Вход…",
    "login.footer": "Нет аккаунта?",
    "login.footerLink": "Регистрация",
    "err.emailPasswordRequired": "Электронная почта и пароль обязательны.",
    "err.serverUnreachable": "Сервер недоступен. Пожалуйста, попробуйте снова.",
    "err.invalidCredentials": "Неверный адрес электронной почты или пароль.",
  },
};

export function t(lang: Lang, key: string): string {
  return translations[lang]?.[key] ?? key;
}

/** Maps backend error/success English strings to translated text. */
const errorMap: Record<string, string> = {
  // Register errors
  "All fields are required.": "err.allFieldsRequired",
  "Please enter a valid email address.": "err.invalidEmail",
  "Password must be at least 6 characters.": "err.shortPassword",
  "Could not send verification email. Please check your email address and try again.":
    "err.emailSendFailed",
  "Enter the 6-digit code from your email.": "err.enterCode",
  "Invalid or expired code. Please request a new email.": "err.invalidCode",
  "This code has expired. Please register again.": "err.codeExpired",
  // Login errors
  "Email and password are required": "err.emailPasswordRequired",
  "Cannot reach the server. Please try again.": "err.serverUnreachable",
  "Invalid email or password": "err.invalidCredentials",
};

const successMap: Record<string, string> = {
  "We sent a 6-digit verification code to your email. Enter it below or click the link in the email.":
    "success.codeSent",
};

export function translateError(lang: Lang, msg: string): string {
  const key = errorMap[msg];
  return key ? t(lang, key) : t(lang, "err.generic");
}

export function translateSuccess(lang: Lang, msg: string): string {
  const key = successMap[msg];
  return key ? t(lang, key) : msg;
}
