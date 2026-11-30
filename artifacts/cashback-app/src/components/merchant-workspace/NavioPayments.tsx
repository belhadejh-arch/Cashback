type Row = Record<string, unknown>;
const words = {
  ar: {
    title: "مدفوعات OneClick Navio", total: "إجمالي المدفوعات المؤكدة", success: "العمليات الناجحة",
    failed: "الفاشلة والملغاة والمنتهية", merchant: "التاجر", order: "رقم الطلب", ref: "مرجع الدفع",
    amount: "المبلغ", date: "التاريخ", status: "الحالة", empty: "لا توجد مدفوعات Navio بعد.",
    note: "هذه محصلات الدفع المؤكدة لدى OneClick وليست أرصدة التجار أو رصيداً متاحاً للسحب. السحب والرسوم يتمان من حسابك التجاري لدى OneClick وفق شروطه.",
    test: "اختبار — منفصل عن الأموال الحقيقية", live: "إنتاج — مدفوعات حقيقية",
    pending: "قيد التحقق", paid: "مدفوع", error: "فشل", expired: "منتهٍ", cancelled: "ملغى",
  },
  en: {
    title: "OneClick Navio payments", total: "Confirmed gross payments", success: "Successful",
    failed: "Failed, cancelled and expired", merchant: "Merchant", order: "Order", ref: "Payment reference",
    amount: "Amount", date: "Date", status: "Status", empty: "No Navio payments yet.",
    note: "These are confirmed gross OneClick collections, not merchant balances or an available withdrawal balance. Withdrawals and fees are managed in your OneClick business account under its terms.",
    test: "Sandbox — separate from real funds", live: "Production — real payments",
    pending: "Pending verification", paid: "Paid", error: "Failed", expired: "Expired", cancelled: "Cancelled",
  },
  fr: {
    title: "Paiements OneClick Navio", total: "Paiements bruts confirmés", success: "Réussis",
    failed: "Échoués, annulés et expirés", merchant: "Commerce", order: "Commande", ref: "Référence",
    amount: "Montant", date: "Date", status: "Statut", empty: "Aucun paiement Navio.",
    note: "Ces encaissements bruts confirmés ne sont ni les soldes des commerces ni un solde retirable. Les retraits et frais sont gérés depuis votre compte professionnel OneClick selon ses conditions.",
    test: "Test — séparé des fonds réels", live: "Production — paiements réels",
    pending: "À vérifier", paid: "Payé", error: "Échoué", expired: "Expiré", cancelled: "Annulé",
  },
};

export function NavioPayments({ orders, merchants, lang }: {
  orders: Row[]; merchants: Row[]; lang: "ar" | "en" | "fr";
}) {
  const t = words[lang];
  const records = orders.filter(order => order.paymentMethodId === "oneclick-navio")
    .sort((a, b) => Number(b.createdAt ?? 0) - Number(a.createdAt ?? 0));
  const money = (n: number) => new Intl.NumberFormat(lang === "ar" ? "ar-DZ" : lang, {
    style: "currency", currency: "DZD",
  }).format(n);
  const label = (status: unknown) => ({
    paid: t.paid, pending: t.pending, failed: t.error, expired: t.expired, cancelled: t.cancelled,
  }[String(status)] ?? String(status));
  return <section className="mw-card" data-testid="navio-admin-payments">
    <div className="mw-card-head"><div><h2>{t.title}</h2><p>{t.note}</p></div></div>
    <div className="mw-grid">{[false, true].map(isSandbox => {
      const rows = records.filter(row => row.isSandbox === isSandbox);
      const paid = rows.filter(row => row.status === "paid");
      return <article className="mw-card" key={String(isSandbox)}>
        <h3>{isSandbox ? t.test : t.live}</h3>
        <div className="mw-balance-split">
          <div><span>{t.total}</span><b>{money(paid.reduce((sum, row) => sum + Number(row.amount), 0))}</b></div>
          <div><span>{t.success}</span><b>{paid.length}</b></div>
          <div><span>{t.failed}</span><b>{rows.filter(row => ["failed", "cancelled", "expired"].includes(String(row.status))).length}</b></div>
        </div>
      </article>;
    })}</div>
    {!records.length ? <p>{t.empty}</p> : <div className="mw-table-wrap"><table className="mw-table">
      <thead><tr>{[t.merchant, t.order, t.ref, t.amount, t.date, t.status].map(item => <th key={item}>{item}</th>)}</tr></thead>
      <tbody>{records.map(row => <tr key={String(row.id)}>
        <td>{String(row.merchantName ?? merchants.find(merchant => merchant.id === row.merchantId)?.name ?? row.merchantId)}</td>
        <td>{String(row.reference ?? row.id)}<small className="mw-table-secondary">{row.isSandbox === true ? t.test : t.live}</small></td>
        <td dir="ltr">{String(row.paymentRef ?? "—")}</td><td>{money(Number(row.amount))}</td>
        <td>{new Date(Number(row.paidAt ?? row.createdAt)).toLocaleString(lang === "ar" ? "ar-DZ" : lang)}</td>
        <td>{label(row.status)}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
