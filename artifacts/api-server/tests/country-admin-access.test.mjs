import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const result = await build({
  entryPoints: [new URL("../src/lib/country-admin-access.ts", import.meta.url).pathname],
  platform: "node",
  format: "esm",
  bundle: true,
  write: false,
});
const access = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`,
);

test("only super admins and country admins can decide customer invoices", () => {
  assert.equal(access.canReviewCashbackInvoices("admin"), true);
  assert.equal(access.canReviewCashbackInvoices("country_admin"), true);
  assert.equal(access.canReviewCashbackInvoices("merchant"), false);
  assert.equal(access.canReviewCashbackInvoices("customer"), false);
});

const fixture = {
  settings: { cashback: 4, platformCommission: 2, claimHours: 72, secret: "never-project" },
  merchants: [
    { id: "dz-merchant", country: "Algeria", logoId: "dz-logo" },
    { id: "ly-merchant", country: "Libya", logoId: "ly-logo" },
  ],
  customers: [
    { id: "dz-customer", country: "Algeria", cbm: { "dz-merchant": 10, "ly-merchant": 20 } },
    { id: "ly-customer", country: "Libya", cbm: { "ly-merchant": 15 } },
  ],
  claims: [
    { id: "dz-claim", mid: "dz-merchant", cid: "dz-customer" },
    { id: "ly-claim", mid: "ly-merchant", cid: "ly-customer" },
  ],
  cbpays: [{ id: "dz-payment", mid: "dz-merchant", cid: "dz-customer" }],
  txns: [{ id: "dz-txn", mid: "dz-merchant" }, { id: "ly-txn", mid: "ly-merchant" }],
  merchantTopups: [{ id: "dz-topup", merchantId: "dz-merchant" }, { id: "ly-topup", merchantId: "ly-merchant" }],
  merchantWithdrawals: [{ id: "dz-withdrawal", merchantId: "dz-merchant" }, { id: "ly-withdrawal", merchantId: "ly-merchant" }],
  merchantStoreChangeRequests: [
    { id: "dz-change", merchantId: "dz-merchant" },
    { id: "ly-change", merchantId: "ly-merchant" },
  ],
  merchantCommissionLedger: [
    { id: "dz-money", merchantId: "dz-merchant" },
    { id: "ly-money", merchantId: "ly-merchant" },
    { id: "global-money" },
  ],
  merchantCommissionSettlements: [
    { id: "dz-settlement", merchantId: "dz-merchant" },
    { id: "ly-settlement", merchantId: "ly-merchant" },
  ],
  audit: [{ id: "global-audit" }],
  notes: [{ id: "dz-note", to: "admin", data: { merchantId: "dz-merchant" } }],
};

test("country scope allows only its country and super admins retain full access", () => {
  const algeria = { role: "country_admin", country: "Algeria" };
  const libya = { role: "country_admin", country: "Libya" };
  assert.equal(access.canAdminAccessCountry(algeria, "Algeria"), true);
  assert.equal(access.canAdminAccessCountry(algeria, "Libya"), false);
  assert.equal(access.canAdminAccessCountry(libya, "ليبيا"), true);
  assert.equal(access.canAdminAccessCountry({ role: "admin" }, "Libya"), true);
});

test("country admin session projection excludes the other country and platform totals", () => {
  const view = access.projectCountryAdminState(
    { role: "country_admin", country: "Algeria" },
    structuredClone(fixture),
  );
  assert.deepEqual(view.merchants.map((row) => row.id), ["dz-merchant"]);
  assert.deepEqual(view.customers.map((row) => row.id), ["dz-customer"]);
  assert.deepEqual(view.claims.map((row) => row.id), ["dz-claim"]);
  assert.deepEqual(view.txns.map((row) => row.id), ["dz-txn"]);
  assert.deepEqual(view.merchantTopups.map((row) => row.id), ["dz-topup"]);
  assert.deepEqual(view.merchantWithdrawals.map((row) => row.id), ["dz-withdrawal"]);
  assert.deepEqual(view.merchantStoreChangeRequests.map((row) => row.id), ["dz-change"]);
  assert.deepEqual(view.merchantCommissionLedger.map((row) => row.id), ["dz-money"]);
  assert.deepEqual(view.merchantCommissionSettlements.map((row) => row.id), ["dz-settlement"]);
  assert.deepEqual(view.audit, []);
  assert.equal(view.settings.secret, undefined);
  assert.deepEqual(view.customers[0].cbm, { "dz-merchant": 10 });
});

test("media access is limited to associated records in the assigned country", () => {
  const profile = { role: "country_admin", country: "Algeria" };
  assert.equal(access.countryAdminCanReadMedia(profile, fixture, "dz-logo"), true);
  assert.equal(access.countryAdminCanReadMedia(profile, fixture, "ly-logo"), false);
  assert.equal(access.countryAdminCanReadMedia(profile, fixture, "unrelated"), false);
});

test("customers without a saved country are associated through their invoices", () => {
  const customer = { id: "dz-customer" };
  assert.equal(access.countryForCustomer(fixture, customer), "Algeria");
});
