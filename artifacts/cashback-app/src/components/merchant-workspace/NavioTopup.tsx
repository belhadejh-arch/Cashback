import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  createOneClickMerchantTopup,
  verifyOneClickMerchantTopup,
} from "@workspace/api-client-react";

type Lang = "ar" | "en" | "fr";
const copy = {
  ar: {
    title: "شحن عبر OneClick Navio", balance: "الرصيد الحالي", amount: "المبلغ بالدينار الجزائري",
    pay: "ادفع الآن", checking: "جارٍ التحقق من OneClick…", pending: "الدفع غير مؤكد بعد. لم يُضف أي رصيد.",
    paid: "أكدت OneClick الدفع وأُضيف مبلغ الشحن مرة واحدة.",
    failed: "لم يكتمل الدفع أو أُلغي. لم يُضف أي رصيد.", expired: "انتهت صلاحية رابط الدفع. لم يُضف أي رصيد.",
    error: "تعذر تأكيد العملية الآن. لم يُضف رصيد دون تأكيد. أعد التحقق من السجل أدناه.",
    config: "الدفع الإلكتروني غير مفعّل بعد. تواصل مع الإدارة أو استخدم الشحن اليدوي.",
    limits: "الحد الأدنى", maximum: "الحد الأقصى", verify: "تحقق من الدفع", resume: "متابعة الدفع",
    processing: "جارٍ إنشاء رابط الدفع…", limitError: "أدخل مبلغاً صحيحاً ضمن الحدود المعروضة.",
    hint: "يُضاف الرصيد فقط بعد التحقق من الدفع لدى OneClick. تبقى التزامات المتجر الحالية خاضعة للتسوية المعتادة.",
    test: "عملية اختبار — لا تمثل أموالاً حقيقية.", orders: "طلبات Navio", reference: "مرجع الدفع",
  },
  en: {
    title: "Fund with OneClick Navio", balance: "Current balance", amount: "Amount in Algerian dinars",
    pay: "Pay now", checking: "Verifying with OneClick…", pending: "Payment is not confirmed. No balance has been added.",
    paid: "OneClick confirmed payment. The top-up was credited once.",
    failed: "Payment failed or was cancelled. No balance was added.", expired: "Payment link expired. No balance was added.",
    error: "Payment could not be verified. Unconfirmed payments are not credited. Verify again below.",
    config: "Online payment is not configured. Contact the administrator or use manual funding.",
    limits: "Minimum", maximum: "Maximum", verify: "Verify payment", resume: "Continue payment",
    processing: "Creating payment link…", limitError: "Enter a valid amount within the displayed limits.",
    hint: "Funds are credited only after verification with OneClick. Existing store obligations follow the usual settlement rules.",
    test: "Test transaction — not real money.", orders: "Navio orders", reference: "Payment reference",
  },
  fr: {
    title: "Recharger avec OneClick Navio", balance: "Solde actuel", amount: "Montant en dinars algériens",
    pay: "Payer maintenant", checking: "Vérification auprès de OneClick…", pending: "Paiement non confirmé. Aucun crédit ajouté.",
    paid: "OneClick a confirmé le paiement. Le rechargement a été crédité une seule fois.",
    failed: "Paiement échoué ou annulé. Aucun crédit ajouté.", expired: "Lien de paiement expiré. Aucun crédit ajouté.",
    error: "Impossible de vérifier le paiement. Aucun crédit sans confirmation. Réessayez ci-dessous.",
    config: "Paiement en ligne non configuré. Contactez l’administration ou utilisez le rechargement manuel.",
    limits: "Minimum", maximum: "Maximum", verify: "Vérifier le paiement", resume: "Continuer le paiement",
    processing: "Création du lien…", limitError: "Saisissez un montant valide dans les limites affichées.",
    hint: "Le crédit dépend de la confirmation OneClick. Les obligations existantes du commerce suivent le règlement habituel.",
    test: "Transaction de test — aucun argent réel.", orders: "Commandes Navio", reference: "Référence de paiement",
  },
};

function safePaymentUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "ocdz.link" || url.hostname.endsWith(".ocdz.link"))
      ? url.href : null;
  } catch { return null; }
}

export function NavioTopup({ lang, balance, minimum, maximum, orders, onRefresh }: {
  lang: Lang; balance: number; minimum: number; maximum?: number;
  orders: Record<string, unknown>[]; onRefresh: () => void;
}) {
  const t = copy[lang];
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const mounted = useRef(true);
  const min = Math.max(1000, minimum);
  const max = Math.min(500000, maximum ?? 500000);
  const money = (value: number) => new Intl.NumberFormat(lang === "ar" ? "ar-DZ" : lang, {
    style: "currency", currency: "DZD",
  }).format(value);
  const navioOrders = orders.filter(order => order.paymentMethodId === "oneclick-navio");
  const verify = async (id: string) => {
    setVerifying(id); setMessage(t.checking);
    try {
      const result = await verifyOneClickMerchantTopup(id);
      if (!mounted.current) return;
      setMessage(result.status === "paid" ? t.paid : result.status === "expired" ? t.expired :
        result.status === "pending" ? t.pending : t.failed);
      refresh.current();
    } catch { if (mounted.current) setMessage(t.error); }
    finally { if (mounted.current) setVerifying(null); }
  };
  useEffect(() => {
    mounted.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("navioOrder");
    if (id && /^top_[a-zA-Z0-9]+$/.test(id)) {
      void verify(id);
      params.delete("navioOrder");
      const query = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
    return () => { mounted.current = false; };
  }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value < min || value > max ||
        Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) {
      setMessage(t.limitError); return;
    }
    setBusy(true); setMessage(t.processing);
    try {
      const result = await createOneClickMerchantTopup({ amount: value });
      const url = safePaymentUrl(result.checkoutUrl);
      if (!url) throw new Error("INVALID_URL");
      window.location.assign(url);
    } catch (error: any) {
      const code = error?.data?.error;
      setMessage(code?.startsWith("ONECLICK_") && (
        code.includes("CONFIGURED") || code.includes("REQUIRED") || code.includes("MODE")
      ) ? t.config : t.error);
      refresh.current();
      setBusy(false);
    }
  };
  return <section className="mw-card" data-testid="navio-topup">
    <div className="mw-card-head"><h2>{t.title}</h2><strong>{t.balance}: {money(balance)}</strong></div>
    <p>{t.hint}</p>
    <form className="mw-form-grid" onSubmit={submit}>
      <label className="mw-field"><span>{t.amount}</span><input className="mw-input" type="number" min={min} max={max}
        step="0.01" value={amount} onChange={event => setAmount(event.target.value)} required disabled={busy}
        data-testid="input-navio-amount" /><small>{t.limits}: {money(min)} · {t.maximum}: {money(max)}</small></label>
      <label className="mw-field"><span>OneClick Navio</span><input className="mw-input" value="OneClick Navio · CIB / EDAHABIA" readOnly /></label>
      <button className="mw-btn mw-btn-primary" disabled={busy} data-testid="button-navio-pay">{busy ? t.processing : t.pay}</button>
    </form>
    {message && <p className="mw-banner" role="status">{message}</p>}
    {navioOrders.length > 0 && <div className="mw-grid" style={{ marginTop: 16 }}><h3>{t.orders}</h3>{navioOrders.slice(0, 20).map(order =>
      <article className="mw-card" key={String(order.id)}>
        <strong>{String(order.reference)} · {money(Number(order.amount))}</strong>
        <p>{String(order.status)} · {t.reference}: <b dir="ltr">{String(order.paymentRef ?? "—")}</b></p>
        {order.isSandbox === true && <small>{t.test}</small>}
        <div className="mw-card-actions">
          {Boolean(order.paymentRef) && <button type="button" className="mw-btn" disabled={verifying !== null}
            onClick={() => void verify(String(order.id))}>{verifying === order.id ? t.checking : t.verify}</button>}
          {order.status === "pending" && safePaymentUrl(order.paymentUrl) &&
            <a className="mw-btn" href={safePaymentUrl(order.paymentUrl)!}>{t.resume}</a>}
        </div>
      </article>,
    )}</div>}
  </section>;
}
