type Language = "ar" | "en" | "fr";

const messages: Record<string, Record<Language, string>> = {
  ONECLICK_NOT_CONFIGURED: {
    ar: "مفتاح Navio غير متاح لخادم الدفع. على الإدارة إضافة ONECLICK_API_KEY إلى متغيرات Netlify بنطاق Functions ثم إعادة النشر.",
    en: "The payment server cannot access the Navio key. Add ONECLICK_API_KEY to the Netlify Functions environment and redeploy.",
    fr: "Le serveur de paiement ne dispose pas de la clé Navio. Ajoutez ONECLICK_API_KEY aux variables Netlify Functions puis redéployez.",
  },
  ONECLICK_MODE_REQUIRED: {
    ar: "إعداد Navio غير مكتمل: ONECLICK_MODE غير محدد في خادم الدفع. يجب على الإدارة تحديد الوضع بما يطابق نوع المفتاح ثم إعادة النشر.",
    en: "Navio setup is incomplete: ONECLICK_MODE is missing on the payment server. Set the mode to match the key type, then redeploy.",
    fr: "Configuration Navio incomplète : ONECLICK_MODE manque sur le serveur. Définissez le mode correspondant à la clé puis redéployez.",
  },
  ONECLICK_MODE_INVALID: {
    ar: "قيمة ONECLICK_MODE غير صالحة. القيم المتاحة هي test للاختبار المعزول أو production للإنتاج، مع مفتاح من النوع المطابق.",
    en: "ONECLICK_MODE is invalid. Use test for isolated testing or production for live payments, with a matching key type.",
    fr: "ONECLICK_MODE est invalide. Utilisez test pour des tests isolés ou production pour les paiements réels, avec la clé correspondante.",
  },
  ONECLICK_KEY_MODE_MISMATCH: {
    ar: "تعذر اعتماد مفتاح Navio. تأكد أنه صحيح ومفعّل وأن نوعه Sandbox أو Production يطابق ONECLICK_MODE. مفتاح الاختبار ليس لتحصيل أموال حقيقية.",
    en: "Navio could not validate the key. Check that it is valid, enabled, and that its Sandbox or Production type matches ONECLICK_MODE. Test keys cannot collect real money.",
    fr: "Navio n’a pas validé la clé. Vérifiez sa validité, son activation et la correspondance Sandbox ou Production avec ONECLICK_MODE. Une clé de test ne collecte pas d’argent réel.",
  },
  ONECLICK_APP_URL_REQUIRED: {
    ar: "عنوان العودة إلى التطبيق غير محدد. على الإدارة ضبط ONECLICK_APP_URL برابط التطبيق الكامل الذي يبدأ بـ https:// ثم إعادة النشر.",
    en: "The app return URL is missing. Set ONECLICK_APP_URL to the full HTTPS app URL, then redeploy.",
    fr: "L’URL de retour manque. Définissez ONECLICK_APP_URL avec l’URL HTTPS complète de l’application puis redéployez.",
  },
  ONECLICK_APP_URL_INVALID: {
    ar: "عنوان العودة إلى التطبيق غير صالح. على الإدارة تصحيح ONECLICK_APP_URL ليكون رابط HTTPS للتطبيق دون بيانات دخول أو معاملات أو جزء #.",
    en: "The app return URL is invalid. ONECLICK_APP_URL must be an HTTPS app URL without credentials, query parameters, or a fragment.",
    fr: "L’URL de retour est invalide. ONECLICK_APP_URL doit être une URL HTTPS sans identifiants, paramètres ni fragment.",
  },
  ONECLICK_ORDER_MODE_MISMATCH: {
    ar: "طلب الشحن تابع لوضع دفع مختلف عن الوضع الحالي. لا يمكن نقله بين الاختبار والإنتاج. أعد الوضع الصحيح للتحقق من هذا الطلب.",
    en: "This top-up belongs to a different payment mode. Orders cannot move between test and production. Restore the matching mode to verify this order.",
    fr: "Ce rechargement appartient à un autre mode. Une commande ne peut pas passer de test à production. Rétablissez le mode correspondant pour la vérifier.",
  },
};

/** Only approved public error codes are shown; never echo provider diagnostics. */
export function navioConfigurationError(error: unknown, language: Language): string | null {
  const code = (error as { data?: { error?: unknown } } | null)?.data?.error;
  if (typeof code !== "string" || !Object.hasOwn(messages, code)) return null;
  return `${messages[code][language]} (${code})`;
}
