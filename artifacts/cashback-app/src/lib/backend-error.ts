type Language = "ar" | "en" | "fr";

export function backendErrorMessage(error: unknown, language: Language): string | null {
  const code = (error as { data?: { error?: string } } | null)?.data?.error;
  if (code === "BACKEND_NOT_CONFIGURED") {
    return {
      ar: "خدمة الحسابات تحتاج إلى إعداد اتصال Neon في Netlify. على الإدارة إضافة NEON_DATABASE_URL ضمن متغيرات Functions ثم إعادة النشر.",
      en: "Account services need the Neon connection configured in Netlify. Add NEON_DATABASE_URL to the Functions environment and redeploy.",
      fr: "Le service des comptes nécessite la connexion Neon dans Netlify. Ajoutez NEON_DATABASE_URL aux variables Functions puis redéployez.",
    }[language];
  }
  if (code === "BACKEND_UNAVAILABLE") {
    return {
      ar: "خدمة الحسابات غير متاحة حالياً. يرجى مراجعة إعدادات Neon وسجل وظائف Netlify ثم إعادة المحاولة.",
      en: "Account services are currently unavailable. Check the Neon settings and Netlify Functions logs, then retry.",
      fr: "Le service des comptes est indisponible. Vérifiez Neon et les journaux Netlify Functions, puis réessayez.",
    }[language];
  }
  return null;
}
