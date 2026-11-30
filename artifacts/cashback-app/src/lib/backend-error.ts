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
  if (code === "DATABASE_SCHEMA_UNAVAILABLE") {
    return {
      ar: "تعذر التسجيل أو الدخول لأن جداول CASH BACK غير متاحة في قاعدة البيانات المتصلة. على الإدارة مراجعة NEON_DATABASE_URL في Netlify وربطه بقاعدة Cashback الأصلية؛ لا تُنشئ حساباً جديداً قبل إصلاح الاتصال.",
      en: "CASH BACK tables are unavailable in the connected database. The administrator must check NEON_DATABASE_URL in Netlify and connect the original Cashback database before registration or sign-in can work.",
      fr: "Les tables CASH BACK sont indisponibles dans la base connectée. L’administration doit vérifier NEON_DATABASE_URL dans Netlify et connecter la base Cashback d’origine.",
    }[language];
  }
  if (code === "DATABASE_CONFIGURATION_ERROR") {
    return {
      ar: "تعذر الوصول إلى قاعدة بيانات الحسابات بسبب إعداد الاتصال أو صلاحياته. على الإدارة تصحيح NEON_DATABASE_URL وصلاحيات قاعدة Cashback في Netlify ثم إعادة النشر.",
      en: "Account database access failed. The administrator must correct NEON_DATABASE_URL and database permissions in Netlify, then redeploy.",
      fr: "L’accès à la base des comptes a échoué. L’administration doit corriger NEON_DATABASE_URL et les autorisations dans Netlify, puis redéployer.",
    }[language];
  }
  if (code === "DATABASE_UNAVAILABLE" || code === "DATABASE_INTERNAL_ERROR") {
    return {
      ar: "قاعدة بيانات الحسابات غير متاحة حالياً. لا يمكن إتمام التسجيل أو الدخول. يرجى المحاولة لاحقاً أو إبلاغ الإدارة بفحص اتصال Neon وسجل Netlify Functions.",
      en: "The account database is unavailable. Registration and sign-in cannot complete. Retry later or ask the administrator to check Neon and Netlify Functions logs.",
      fr: "La base des comptes est indisponible. L’inscription et la connexion ne peuvent pas aboutir. Réessayez plus tard ou contactez l’administration.",
    }[language];
  }
  return null;
}
