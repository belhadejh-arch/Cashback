type Language = "ar" | "en" | "fr";

const messages: Record<string, Record<Language, string>> = {
  ONECLICK_NOT_CONFIGURED: {
    ar: "مفتاح Navio غير متاح لخادم الدفع. على الإدارة إضافة ONECLICK_API_KEY إلى متغيرات Netlify بنطاق Functions ثم إعادة النشر.",
    en: "The payment server cannot access the Navio key. Add ONECLICK_API_KEY to the Netlify Functions environment and redeploy.",
    fr: "Le serveur de paiement ne dispose pas de la clé Navio. Ajoutez ONECLICK_API_KEY aux variables Netlify Functions puis redéployez.",
  },
  ONECLICK_MODE_REQUIRED: {
    ar: "أعد نشر آخر تحديث لتشغيل Navio الحقيقي تلقائياً، أو اضبط ONECLICK_MODE على production حرفياً في Netlify.",
    en: "Redeploy the latest update to default to live Navio payments, or set ONECLICK_MODE to exactly production in Netlify.",
    fr: "Redéployez la dernière version pour utiliser Navio réel par défaut, ou définissez ONECLICK_MODE exactement sur production dans Netlify.",
  },
  ONECLICK_MODE_INVALID: {
    ar: "قيمة ONECLICK_MODE غير صالحة. احذف هذا المتغير من Netlify ليعمل الدفع الحقيقي افتراضياً بعد نشر التحديث، أو اجعل قيمته production فقط دون علامات اقتباس أو نص إضافي ثم أعد النشر.",
    en: "ONECLICK_MODE is invalid. Remove it to use the live default after deploying this update, or set its value to production only, without quotes or additional text, and redeploy.",
    fr: "ONECLICK_MODE est invalide. Supprimez-le pour utiliser le mode réel par défaut après déploiement, ou saisissez uniquement production sans guillemets ni texte supplémentaire, puis redéployez.",
  },
  ONECLICK_PRODUCTION_REQUIRED: {
    ar: "هذا الموقع مخصص للدفع الحقيقي فقط. احذف ONECLICK_MODE أو اضبطه على production وأعد النشر. وضع Sandbox غير مسموح على الموقع المنشور.",
    en: "This deployed site accepts live payments only. Remove ONECLICK_MODE or set it to production and redeploy. Sandbox mode is not allowed.",
    fr: "Ce site déployé accepte uniquement les paiements réels. Supprimez ONECLICK_MODE ou définissez-le sur production puis redéployez. Le mode Sandbox est interdit.",
  },
  ONECLICK_PRODUCTION_KEY_REQUIRED: {
    ar: "OneClick أكد أن المفتاح المضاف Sandbox وليس مفتاح تحصيل حقيقي. استبدل ONECLICK_API_KEY بمفتاح Production من حسابك التجاري في OneClick داخل Netlify Functions ثم أعد النشر. تغيير الوضع وحده لا يحوّل المفتاح التجريبي إلى مفتاح حقيقي.",
    en: "OneClick identified the key as Sandbox, not a live collection key. Replace ONECLICK_API_KEY in Netlify Functions with your OneClick business Production key and redeploy. Changing the mode cannot convert a Sandbox key.",
    fr: "OneClick a identifié une clé Sandbox, pas une clé d’encaissement réel. Remplacez ONECLICK_API_KEY dans Netlify Functions par la clé Production de votre compte professionnel puis redéployez. Changer le mode ne convertit pas la clé.",
  },
  ONECLICK_KEY_MODE_MISMATCH: {
    ar: "تعذر اعتماد مفتاح Navio للتحصيل الحقيقي. تأكد أن ONECLICK_API_KEY هو مفتاح Production صحيح ومفعّل لحسابك التجاري لدى OneClick، ثم أعد النشر.",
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
