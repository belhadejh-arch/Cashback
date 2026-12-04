import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  createPayMasterMerchantTopup,
  verifyPayMasterMerchantTopup,
} from "@workspace/api-client-react";

type Lang = "ar" | "en" | "fr";
type Row = Record<string, unknown>;
const copy = {
  ar: {
    title: "شحن بالبطاقة عبر PayMaster", balance: "الرصيد الحالي", amount: "المبلغ بالدينار الليبي",
    pay: "ادفع بالبطاقة", processing: "جارٍ إنشاء فاتورة آمنة…", orders: "مدفوعات PayMaster",
    pending: "الدفع لم يتأكد بعد. لم يُضف رصيد.", paid: "تم تأكيد الدفع وإضافة الرصيد مرة واحدة.",
    failed: "رُفض الدفع. لم يُضف أي رصيد.", cancelled: "أُلغي الدفع. لم يُضف أي رصيد.",
    error: "تعذر بدء الدفع أو التحقق منه. لم يُضف رصيد غير مؤكد.",
    config: "إعداد PayMaster غير مكتمل. اطلب من الإدارة مراجعة PAYMASTER_API_TOKEN وPAYMASTER_MERCHANT_ID وPayment_Method في Netlify Functions.",
    verify: "تحقق من الدفع", resume: "متابعة الدفع", reference: "رقم العملية",
    unavailable: "تعذر الاتصال بـPayMaster. تحقق من الإعدادات ثم حاول مجدداً.",
    hint: "سيتم فتح صفحة PayMaster الآمنة لإدخال بيانات البطاقة. لا تُحفظ أرقام البطاقة في CASH BACK.",
    setup: "إعداد التاجر غير مكتمل في PayMaster. تواصل مع الإدارة.",
    rejected: "رفض PayMaster إنشاء الفاتورة. تحقق الإدارة من رمز الخطأ وحدود الحساب؛ لم يُضف أي رصيد.",
    paymentLimit: "رفض PayMaster هذا المبلغ بسبب حد الحساب أو حد العملية. راجع الحد المسموح للمبالغ في حساب PayMaster.",
    diagnostic: "رمز الدعم",
  },
  en: {
    title: "Top up by card with PayMaster", balance: "Current balance", amount: "Amount in Libyan dinars",
    pay: "Pay by card", processing: "Creating secure invoice…", orders: "PayMaster payments",
    pending: "Payment is not confirmed. No balance was added.", paid: "Payment confirmed and balance credited once.",
    failed: "Payment was rejected. No balance was added.", cancelled: "Payment was cancelled. No balance was added.",
    error: "Payment could not be created or verified. Unconfirmed funds are never credited.",
    config: "PayMaster is not configured. Ask the administrator to check PAYMASTER_API_TOKEN, PAYMASTER_MERCHANT_ID, and Payment_Method in Netlify Functions.",
    verify: "Verify payment", resume: "Continue payment", reference: "Payment ID",
    unavailable: "PayMaster is unavailable. Check its configuration and retry.",
    hint: "You will enter card details on PayMaster's secure page. CASH BACK never stores card numbers.",
    setup: "The PayMaster merchant setup is incomplete. Contact the administrator.",
    rejected: "PayMaster rejected the invoice. Ask the administrator to check the provider code and account limits; no balance was added.",
    paymentLimit: "PayMaster rejected this amount due to an account or transaction limit. Check the live limits in the PayMaster account.",
    diagnostic: "Support code",
  },
  fr: {
    title: "Recharger par carte avec PayMaster", balance: "Solde actuel", amount: "Montant en dinars libyens",
    pay: "Payer par carte", processing: "Création de la facture sécurisée…", orders: "Paiements PayMaster",
    pending: "Paiement non confirmé. Aucun crédit ajouté.", paid: "Paiement confirmé et crédit ajouté une seule fois.",
    failed: "Paiement refusé. Aucun crédit ajouté.", cancelled: "Paiement annulé. Aucun crédit ajouté.",
    error: "Paiement impossible à créer ou vérifier. Aucun crédit sans confirmation.",
    config: "PayMaster n’est pas configuré. Demandez à l’administration de vérifier PAYMASTER_API_TOKEN, PAYMASTER_MERCHANT_ID et Payment_Method dans Netlify Functions.",
    verify: "Vérifier", resume: "Continuer le paiement", reference: "Identifiant du paiement",
    unavailable: "PayMaster est indisponible. Vérifiez la configuration puis réessayez.",
    hint: "Les données de carte sont saisies sur la page sécurisée PayMaster. CASH BACK ne stocke aucun numéro de carte.",
    setup: "La configuration du compte PayMaster est incomplète. Contactez l’administration.",
    rejected: "PayMaster a refusé la facture. Demandez à l’administration de vérifier le code fournisseur et les limites du compte ; aucun solde n’a été ajouté.",
    paymentLimit: "PayMaster a refusé ce montant en raison d’une limite de compte ou de transaction. Vérifiez les limites actives du compte PayMaster.",
    diagnostic: "Code support",
  },
};

function paymentUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "psp.paymaster.ly" || url.hostname.endsWith(".psp.paymaster.ly"))
      ? url.href : null;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown, messages: typeof copy.ar): string {
  const data = (error as { data?: { error?: unknown; providerCode?: unknown; providerHttpStatus?: unknown; providerDetail?: unknown } } | null)?.data;
  const code = data?.error;
  const providerCode = String(data?.providerCode ?? "").toLowerCase();
  const diagnostic = [data?.providerCode, data?.providerHttpStatus ? `HTTP ${String(data.providerHttpStatus)}` : null, data?.providerDetail]
    .filter(Boolean).join(" · ");
  if (code === "PAYMASTER_NOT_CONFIGURED" || code === "PAYMASTER_CONFIGURATION_INVALID") return messages.config;
  if (code === "PAYMASTER_CREDENTIALS_REJECTED") return `${messages.setup}${diagnostic ? ` (${diagnostic})` : ""}`;
  if (providerCode.includes("paymentlimitexceeded") || providerCode.includes("invalidamount")) {
    return `${messages.paymentLimit}${diagnostic ? ` (${diagnostic})` : ""}`;
  }
  if (code === "PAYMASTER_REQUEST_REJECTED") return `${messages.rejected}${diagnostic ? ` (${diagnostic})` : ""}`;
  if (code === "PAYMASTER_UNAVAILABLE" || code === "PAYMASTER_INVALID_RESPONSE") return messages.unavailable;
  return messages.error;
}

export function PayMasterTopup({ lang, balance, minimum, maximum, orders, onRefresh }: {
  lang: Lang;
  balance: number;
  minimum: number;
  maximum?: number;
  orders: Row[];
  onRefresh: () => void;
}) {
  const t = copy[lang];
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const mounted = useRef(true);
  const min = Math.max(0.01, minimum);
  const max = maximum == null ? undefined : maximum;
  const money = (value: number) => new Intl.NumberFormat(lang === "ar" ? "ar-LY" : lang, {
    style: "currency", currency: "LYD",
  }).format(value);
  const paymasterOrders = orders.filter((order) => order.paymentMethodId === "paymaster-card");

  const verify = async (id: string) => {
    setChecking(id);
    try {
      const result = await verifyPayMasterMerchantTopup(id);
      if (!mounted.current) return;
      setMessage(result.status === "paid" ? t.paid : result.status === "failed" ? t.failed :
        result.status === "cancelled" ? t.cancelled : t.pending);
      refresh.current();
    } catch (error) {
      if (mounted.current) setMessage(errorMessage(error, t));
    } finally {
      if (mounted.current) setChecking(null);
    }
  };

  useEffect(() => {
    mounted.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("paymasterOrder");
    if (id && /^top_[a-zA-Z0-9]+$/.test(id)) {
      void verify(id);
      params.delete("paymasterOrder");
      const query = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
    return () => { mounted.current = false; };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || !Number.isSafeInteger(Math.round(value * 100)) ||
      value < min || (max !== undefined && value > max)) {
      setMessage(t.error);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await createPayMasterMerchantTopup({ amount: value });
      const url = paymentUrl(result.checkoutUrl);
      if (!url) throw new Error("INVALID_PAYMASTER_URL");
      window.location.assign(url);
    } catch (error) {
      setMessage(errorMessage(error, t));
      refresh.current();
      setBusy(false);
    }
  };

  return <section className="mw-card" data-testid="paymaster-topup">
    <div className="mw-card-head">
      <h2>{t.title}</h2>
      <strong>{t.balance}: {money(balance)}</strong>
    </div>
    <p>{t.hint}</p>
    <form className="mw-form-grid" onSubmit={submit}>
      <label className="mw-field">
        <span>{t.amount}</span>
        <input
          className="mw-input"
          type="number"
          min={min}
          max={max}
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          required
          disabled={busy}
          data-testid="input-paymaster-amount"
        />
      </label>
      <button
        className="mw-btn mw-btn-primary"
        type="submit"
        disabled={busy}
        data-testid="button-paymaster-pay"
      >
        {busy ? t.processing : t.pay}
      </button>
    </form>
    {message && <p className="mw-banner" role="status">{message}</p>}
    {paymasterOrders.length > 0 && <div className="mw-grid" style={{ marginTop: 16 }}>
      <h3>{t.orders}</h3>
      {paymasterOrders.slice(0, 20).map((order) => {
        const orderId = String(order.id ?? "");
        return <article className="mw-card" key={orderId}>
          <strong>{String(order.reference ?? "")} · {money(Number(order.amount))}</strong>
          <p>{String(order.status ?? "")} · {t.reference}: <b dir="ltr">{String(order.paymentRef ?? "—")}</b></p>
          {Boolean(order.lastError || order.providerErrorCode) && <small data-testid={`paymaster-diagnostic-${orderId}`}>
            {t.diagnostic}: {String(order.providerErrorCode ?? order.lastError)}
            {order.providerHttpStatus ? ` · HTTP ${String(order.providerHttpStatus)}` : ""}
            {order.providerDetail ? ` · ${String(order.providerDetail)}` : ""}
          </small>}
          <div className="mw-card-actions">
            {Boolean(order.paymentRef) && order.status === "pending" &&
              <button
                type="button"
                className="mw-btn"
                disabled={checking !== null}
                onClick={() => void verify(orderId)}
                data-testid={`button-paymaster-verify-${orderId}`}
              >
                {checking === orderId ? t.processing : t.verify}
              </button>}
            {order.status === "pending" && paymentUrl(order.paymentUrl) &&
              <a className="mw-btn" href={paymentUrl(order.paymentUrl)!}>{t.resume}</a>}
          </div>
        </article>;
      })}
    </div>}
  </section>;
}
