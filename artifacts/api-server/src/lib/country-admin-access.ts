type Row = Record<string, any>;

export type CountryAdminProfile = {
  role: string;
  country?: "Algeria" | "Libya";
};

export function canReviewCashbackInvoices(role: unknown): boolean {
  return role === "admin" || role === "country_admin";
}

export function normalizeAdminCountry(value: unknown): "Algeria" | "Libya" | null {
  const country = String(value ?? "").trim().toLowerCase();
  if (["algeria", "algérie", "dz", "الجزائر"].includes(country)) return "Algeria";
  if (["libya", "libye", "ly", "ليبيا"].includes(country)) return "Libya";
  return null;
}

export function canAdminAccessCountry(
  profile: CountryAdminProfile,
  country: unknown,
): boolean {
  return profile.role === "admin" ||
    (profile.role === "country_admin" &&
      Boolean(profile.country) &&
      normalizeAdminCountry(country) === profile.country);
}

export function projectCountryAdminState(
  profile: CountryAdminProfile,
  state: Row,
): Row {
  const country = profile.country;
  if (profile.role !== "country_admin" || !country) return state;
  const allMerchants = Array.isArray(state.merchants) ? state.merchants : [];
  const merchants = allMerchants.filter(
    (merchant: Row) => normalizeAdminCountry(merchant.country) === country,
  );
  const merchantIds = new Set(merchants.map((merchant: Row) => String(merchant.id)));
  const claims = (Array.isArray(state.claims) ? state.claims : [])
    .filter((claim: Row) => merchantIds.has(String(claim.mid)));
  const cbpays = (Array.isArray(state.cbpays) ? state.cbpays : [])
    .filter((payment: Row) => merchantIds.has(String(payment.mid)));
  const customerIds = new Set([
    ...claims.map((claim: Row) => String(claim.cid)),
    ...cbpays.map((payment: Row) => String(payment.cid)),
  ]);
  const customers = (Array.isArray(state.customers) ? state.customers : [])
    .filter((customer: Row) =>
      normalizeAdminCountry(customer.country) === country ||
      customerIds.has(String(customer.id)),
    );
  const scopedCustomerIds = new Set(customers.map((customer: Row) => String(customer.id)));
  const currency = country === "Libya" ? "LYD" : "DZD";
  const settings = state.settings && typeof state.settings === "object" ? state.settings : {};
  const scopedNotes = (Array.isArray(state.notes) ? state.notes : [])
    .filter((note: Row) => {
      if (note.to !== "admin") return false;
      if (normalizeAdminCountry(note.country) === country) return true;
      return merchantIds.has(String(note.merchantId ?? note.data?.merchantId ?? ""));
    });

  return {
    settings: {
      claimHours: Number(settings.claimHours ?? 720),
      minimumTopupDzd: currency === "DZD" ? Number(settings.minimumTopupDzd ?? 1000) : undefined,
      minimumTopupLyd: currency === "LYD" ? Number(settings.minimumTopupLyd ?? 10) : undefined,
      enabledCurrencies: [currency],
      enabledLanguages: Array.isArray(settings.enabledLanguages)
        ? settings.enabledLanguages
        : ["ar", "en", "fr"],
      notificationsEnabled: settings.notificationsEnabled !== false,
    },
    categories: Array.isArray(state.categories) ? state.categories : [],
    merchants,
    customers: customers.map((customer: Row) => ({
      ...customer,
      cbm: Object.fromEntries(
        Object.entries(customer.cbm ?? {}).filter(([merchantId]) => merchantIds.has(merchantId)),
      ),
    })),
    claims,
    invoiceDuplicateAttempts: (Array.isArray(state.invoiceDuplicateAttempts)
      ? state.invoiceDuplicateAttempts
      : []).filter((attempt: Row) =>
      merchantIds.has(String(attempt.mid ?? attempt.merchantId)),
    ),
    txns: (Array.isArray(state.txns) ? state.txns : [])
      .filter((entry: Row) => merchantIds.has(String(entry.mid))),
    cbpays,
    merchantTopups: (Array.isArray(state.merchantTopups) ? state.merchantTopups : [])
      .filter((entry: Row) => merchantIds.has(String(entry.merchantId ?? entry.mid))),
    merchantWithdrawals: (Array.isArray(state.merchantWithdrawals) ? state.merchantWithdrawals : [])
      .filter((entry: Row) => merchantIds.has(String(entry.merchantId ?? entry.mid))),
    merchantStoreChangeRequests: (Array.isArray(state.merchantStoreChangeRequests)
      ? state.merchantStoreChangeRequests
      : []).filter((entry: Row) => merchantIds.has(String(entry.merchantId))),
    notes: scopedNotes,
    // Financial records are limited to their assigned merchants; no platform-wide totals are projected.
    merchantCommissionLedger: (Array.isArray(state.merchantCommissionLedger)
      ? state.merchantCommissionLedger
      : []).filter((entry: Row) => merchantIds.has(String(entry.merchantId ?? entry.mid))),
    merchantCommissionSettlements: (Array.isArray(state.merchantCommissionSettlements)
      ? state.merchantCommissionSettlements
      : []).filter((entry: Row) => merchantIds.has(String(entry.merchantId ?? entry.mid))),
    audit: [],
  };
}

export function countryAdminCanReadMedia(
  profile: CountryAdminProfile,
  state: Row,
  photoId: string,
): boolean {
  if (profile.role === "admin") return true;
  if (profile.role !== "country_admin" || !profile.country) return false;
  const merchants = Array.isArray(state.merchants) ? state.merchants : [];
  const inCountry = (merchantId: unknown) =>
    merchants.some((merchant: Row) =>
      String(merchant.id) === String(merchantId) &&
      normalizeAdminCountry(merchant.country) === profile.country,
    );
  if (merchants.some((merchant: Row) =>
    inCountry(merchant.id) && [merchant.logoId, merchant.coverId].includes(photoId),
  )) return true;
  if ((Array.isArray(state.claims) ? state.claims : []).some((claim: Row) =>
    inCountry(claim.mid) && (claim.photoId === photoId || claim.id === photoId),
  )) return true;
  if ((Array.isArray(state.invoiceDuplicateAttempts) ? state.invoiceDuplicateAttempts : [])
    .some((attempt: Row) =>
      inCountry(attempt.mid ?? attempt.merchantId) && attempt.photoId === photoId,
    )) return true;
  if ((Array.isArray(state.merchantTopups) ? state.merchantTopups : []).some((entry: Row) =>
    inCountry(entry.merchantId ?? entry.mid) &&
    [entry.proofId, entry.photoId, entry.mediaId, entry.objectId].includes(photoId),
  )) return true;
  return (Array.isArray(state.merchantWithdrawals) ? state.merchantWithdrawals : [])
    .some((entry: Row) =>
      inCountry(entry.merchantId ?? entry.mid) &&
      [entry.transferProofId, entry.proofId, entry.photoId].includes(photoId),
    );
}

export function countryForCustomer(state: Row, customer: Row): "Algeria" | "Libya" | null {
  const direct = normalizeAdminCountry(customer.country);
  if (direct) return direct;
  const merchants = Array.isArray(state.merchants) ? state.merchants : [];
  const merchantIds = new Set(
    [
      ...(Array.isArray(state.claims) ? state.claims : []),
      ...(Array.isArray(state.cbpays) ? state.cbpays : []),
    ]
      .filter((claim: Row) => String(claim.cid) === String(customer.id))
      .map((claim: Row) => String(claim.mid)),
  );
  const associated = merchants.find((merchant: Row) => merchantIds.has(String(merchant.id)));
  return normalizeAdminCountry(associated?.country);
}
