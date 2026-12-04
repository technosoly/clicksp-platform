import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, PageHeader, selectClass } from "@/components/admin/admin-ui";
import { Input } from "@/components/ui/input";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { adminPage } from "@/modules/identity/api/admin-page";
import { orderPaymentsForAdmin } from "@/modules/payments/service/payments-admin";
import { cancelOrderAction, fulfilOrderAction, updateOrderAction } from "@/modules/sales/api/order-admin-actions";
import { DELIVERY_METHODS } from "@/modules/sales/domain/delivery";
import { refundAction } from "@/modules/sales/api/return-actions";
import { REFUND_METHODS } from "@/modules/sales/domain/returns";
import { orderForAdmin } from "@/modules/sales/service/orders-admin";
import { orderRefundsForAdmin } from "@/modules/sales/service/returns";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";
import { PROVINCES, provinceName } from "@/modules/shipping/service/provinces";

export default async function AdminOrderPage({ params }: { params: Promise<{ locale: string; number: string }> }) {
  const { locale: raw, number } = await params;
  setRequestLocale(raw);
  const locale = raw === "en" ? "en" : "fa";
  const { data } = await adminPage(
    raw,
    async (actor) => {
      const found = await orderForAdmin(actor, number);
      return found ? { ...found, payments: await orderPaymentsForAdmin(actor, found.order.id), money: await orderRefundsForAdmin(actor, found.order.id) } : null;
    },
    `/admin/orders/${number}`,
  );
  if (!data) notFound();
  const { order, canCancel, canEdit, payments, fulfilStep, shipments } = data;
  const d = await getTranslations("Delivery");
  const pickup = order.deliveryMethod === "pickup";
  // The fulfil card's wording: pickup is handed over at the store, without a tracking code.
  const fulfilKey = fulfilStep && pickup ? "handover" : fulfilStep;
  const p = await getTranslations("AdminPayments");
  const r = await getTranslations("AdminReturns");
  const [t, s, o, unit] = await Promise.all([getTranslations("AdminOrders"), getTranslations("Orders.status"), getTranslations("Orders"), getDisplayUnit()]);
  const money = (v: bigint) => formatMoney(v, { locale, unit });
  const date = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-ca-persian" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
  const address = pickup ? undefined : order.addresses[0];
  const editAddress = order.addresses[0];
  const method = order.shippingMethod?.translations.find((x) => x.locale === locale) ?? order.shippingMethod?.translations[0];
  const title = t("orderNumber", { number: formatCount(Number(order.orderNumber), locale).replace(/[٬,]/g, "") });

  return (
    <>
      <PageHeader title={title} description={`${s(order.status === "processing" ? "paid" : order.status === "delivered" ? "shipped" : order.status)} · ${date.format(order.placedAt)}`} testId="admin-order-heading" actions={<Link href="/admin/orders" className="text-sm underline">{t("back")}</Link>} />
      <Card title={t("customer")}>
        <p className="text-sm">
          {order.customerName} ·{" "}
          <span dir="ltr" data-testid="admin-order-phone">
            {order.customerPhone}
          </span>
        </p>
        {order.customerNote ? <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm">{order.customerNote}</p> : null}
      </Card>
      <Card title={t("items")}>
        <ul className="divide-y text-sm" data-testid="admin-order-items">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 py-2">
              <span>
                {(locale === "en" ? i.titleEn : null) ?? i.titleFa}{" "}
                <span dir="ltr" className="text-xs text-muted-foreground">
                  {i.sku}
                </span>
                <span className="block text-muted-foreground">
                  {formatCount(i.quantity, locale)} × {money(i.unitPrice)}
                </span>
              </span>
              <span className="font-semibold">{money(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1 border-t pt-3 text-sm">
          {order.deliveryMethod ? (
            <>
              <dt>{d(`methods.${order.deliveryMethod}`)}</dt>
              <dd data-testid="admin-order-delivery">{order.shippingTotal > 0n ? money(order.shippingTotal) : d(`cost.${order.deliveryMethod}`)}</dd>
            </>
          ) : (
            <>
              <dt>{method ? o("shippingVia", { method: method.name }) : o("shipping")}</dt>
              <dd>{money(order.shippingTotal)}</dd>
            </>
          )}
          <dt className="font-bold">{o("total")}</dt>
          <dd className="font-bold" data-testid="admin-order-total">
            {money(order.grandTotal)}
          </dd>
        </dl>
      </Card>
      {address ? (
        <Card title={o("deliverTo")}>
          <p className="text-sm">{address.recipientName}</p>
          <p className="text-sm">{[address.provinceCode ? provinceName(address.provinceCode, locale) : address.province, address.city, address.addressLine].join(o("addressSeparator"))}</p>
          <p dir="ltr" className="text-start text-sm">
            {[address.plaque, address.unit, address.postalCode, address.phone].filter(Boolean).join(" · ")}
          </p>
        </Card>
      ) : null}
      {pickup ? (
        <Card title={d("methods.pickup")} testId="admin-order-pickup">
          <p className="text-sm">{d("notices.pickup")}</p>
        </Card>
      ) : null}
      {payments ? (
        <Card title={p("orderPayments")} testId="admin-order-payments">
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{p("noPayments")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {payments.map((pay) => (
                <li key={pay.id} className="flex flex-wrap gap-x-3 gap-y-1 py-2" data-testid="admin-order-payment">
                  <span className="font-semibold">{p(`status.${pay.status}`)}</span>
                  <span>{p.has(`gateways.${pay.provider.code}`) ? p(`gateways.${pay.provider.code}`) : pay.provider.code}</span>
                  <span>{money(pay.amount)}</span>
                  <span>{date.format(pay.initiatedAt)}</span>
                  {pay.providerReference ? (
                    <span>
                      {p("reference")} <span dir="ltr">{pay.providerReference}</span>
                    </span>
                  ) : null}
                  {pay.maskedCard ? <span dir="ltr">{pay.maskedCard}</span> : null}
                  {pay.failureCode ? <span className="text-muted-foreground" dir="ltr">{pay.failureCode}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
      {data.money && (data.money.returns.length > 0 || data.money.refunds.length > 0) ? (
        <Card title={r("orderTitle")} testId="admin-order-returns">
          <ul className="divide-y text-sm">
            {data.money.returns.map((ret) => (
              <li key={ret.id} className="flex flex-wrap gap-3 py-1.5">
                <Link href={`/admin/returns/${ret.returnNumber}`} className="font-semibold underline">
                  {r("returnNumber", { number: ret.returnNumber.toString() })}
                </Link>
                <span>{r(`status.${ret.status}`)}</span>
                <span>{r(`reasons.${ret.reason}`)}</span>
              </li>
            ))}
            {data.money.refunds.map((ref) => (
              <li key={ref.id} className="flex flex-wrap gap-3 py-1.5" data-testid="admin-order-refund">
                <span className="font-semibold">{r("refunded", { amount: money(ref.amount) })}</span>
                <span>{r(`methods.${ref.method}`)}</span>
                <span>{date.format(ref.createdAt)}</span>
                {ref.createdBy.name ? <span>{ref.createdBy.name}</span> : null}
                <span className="text-muted-foreground">{ref.reason}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {data.money?.canRefund ? (
        <Card title={r("refundTitle")} description={r("orderRefundHelp", { remaining: money(data.money.remaining) })}>
          <ActionForm action={refundAction} submitLabel={r("refund")} submitVariant="outline" testId="admin-order-refund-form" namespace="AdminReturns">
            <input type="hidden" name="orderNumber" value={order.orderNumber.toString()} />
            <input type="hidden" name="idempotencyKey" value={randomUUID()} />
            <input type="hidden" name="unit" value={unit} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={r("amount", { unit: r(`unit.${unit}`) })} htmlFor="order-refund-amount">
                <Input id="order-refund-amount" name="amount" inputMode="numeric" dir="ltr" required />
              </Field>
              <Field label={r("method")} htmlFor="order-refund-method">
                <select id="order-refund-method" name="method" className={selectClass}>
                  {REFUND_METHODS.map((m) => (
                    <option key={m} value={m}>{r(`methods.${m}`)}</option>
                  ))}
                </select>
              </Field>
              <Field label={r("reason")} htmlFor="order-refund-reason">
                <Input id="order-refund-reason" name="reason" maxLength={500} required />
              </Field>
            </div>
          </ActionForm>
        </Card>
      ) : null}
      {fulfilStep && fulfilKey ? (
        <Card title={t(`fulfil.${fulfilKey}.title`)} description={t(`fulfil.${fulfilKey}.help`)} testId="admin-order-fulfil">
          <ActionForm action={fulfilOrderAction} submitLabel={t(`fulfil.${fulfilKey}.submit`)} testId={`admin-order-${fulfilKey}`} namespace="AdminOrders">
            <input type="hidden" name="orderNumber" value={order.orderNumber.toString()} />
            <input type="hidden" name="step" value={fulfilStep} />
            {!pickup ? (
              <Field label={t("fulfil.trackingCode")} htmlFor="tracking-code" hint={t("fulfil.trackingHint")}>
                <Input id="tracking-code" name="trackingCode" dir="ltr" maxLength={40} />
              </Field>
            ) : null}
          </ActionForm>
        </Card>
      ) : null}
      {shipments.length > 0 ? (
        <Card title={t("shipments")}>
          <ul className="divide-y text-sm" data-testid="admin-order-shipments">
            {shipments.map((sh) => (
              <li key={sh.id} className="flex flex-wrap gap-x-3 gap-y-1 py-1.5">
                <span dir="ltr">{sh.warehouse.code}</span>
                <span>{t(`shipmentStatus.${sh.status}`)}</span>
                {sh.trackingCode ? <span dir="ltr">{sh.trackingCode}</span> : null}
                {sh.shippedAt ? <span>{date.format(sh.shippedAt)}</span> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card title={t("stock")} description={t("stockHelp")}>
        <ul className="divide-y text-sm" data-testid="admin-order-holds">
          {order.reservations.map((r, n) => (
            <li key={n} className="flex flex-wrap justify-between gap-2 py-1.5">
              <span dir="ltr">
                {r.balance.warehouse.code} / {r.balance.location.code}
              </span>
              <span>{formatCount(r.quantity, locale)}</span>
              <span>{t(`holds.${r.status}`)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t("history")}>
        <ul className="space-y-1 text-sm" data-testid="admin-order-history">
          {order.statusHistory.map((h, n) => (
            <li key={n}>
              {date.format(h.createdAt)} · {s(h.toStatus)}
              {h.actor?.name ? ` · ${h.actor.name}` : ""}
              {h.reason ? ` · ${h.reason === "payment_window_expired" ? t("expiredReason") : h.reason === "online_payment" ? t("onlinePaymentReason") : h.reason}` : ""}
            </li>
          ))}
        </ul>
      </Card>
      {canEdit ? (
        <Card title={t("edit.title")} description={t("edit.help")} testId="admin-order-edit">
          <ActionForm action={updateOrderAction} submitLabel={t("edit.submit")} testId="admin-order-edit-form" namespace="AdminOrders">
            <input type="hidden" name="orderNumber" value={order.orderNumber.toString()} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t("edit.customerName")} htmlFor="edit-customer-name">
                <Input id="edit-customer-name" name="customerName" defaultValue={order.customerName} required maxLength={160} />
              </Field>
              <Field label={t("edit.customerPhone")} htmlFor="edit-customer-phone">
                <Input id="edit-customer-phone" name="customerPhone" defaultValue={order.customerPhone.replace(/^\+98/, "0")} dir="ltr" inputMode="tel" required maxLength={20} />
              </Field>
              <Field label={t("delivery")} htmlFor="edit-delivery">
                <select id="edit-delivery" name="delivery" defaultValue={order.deliveryMethod ?? "shipping"} className={selectClass} data-testid="admin-order-edit-delivery">
                  {DELIVERY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {d(`methods.${m}`)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <fieldset className="space-y-3 rounded-md border p-3">
              <legend className="px-1 text-sm text-muted-foreground">{t("edit.addressHelp")}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("edit.recipientName")} htmlFor="edit-recipient-name">
                  <Input id="edit-recipient-name" name="recipientName" defaultValue={editAddress?.recipientName ?? order.customerName} maxLength={160} />
                </Field>
                <Field label={t("edit.recipientPhone")} htmlFor="edit-recipient-phone">
                  <Input id="edit-recipient-phone" name="recipientPhone" defaultValue={(editAddress?.phone ?? order.customerPhone).replace(/^\+98/, "0")} dir="ltr" inputMode="tel" maxLength={20} />
                </Field>
                <Field label={t("edit.province")} htmlFor="edit-province">
                  <select id="edit-province" name="provinceCode" defaultValue={editAddress?.provinceCode ?? ""} className={selectClass}>
                    <option value="">{t("edit.chooseProvince")}</option>
                    {PROVINCES.map((pr) => (
                      <option key={pr.code} value={pr.code}>
                        {pr[locale]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("edit.city")} htmlFor="edit-city">
                  <Input id="edit-city" name="city" defaultValue={editAddress?.city ?? ""} maxLength={100} />
                </Field>
              </div>
              <Field label={t("edit.addressLine")} htmlFor="edit-address">
                <Input id="edit-address" name="addressLine" defaultValue={editAddress?.addressLine ?? ""} maxLength={500} />
              </Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label={t("edit.plaque")} htmlFor="edit-plaque">
                  <Input id="edit-plaque" name="plaque" defaultValue={editAddress?.plaque ?? ""} maxLength={20} />
                </Field>
                <Field label={t("edit.unit")} htmlFor="edit-unit">
                  <Input id="edit-unit" name="unit" defaultValue={editAddress?.unit ?? ""} maxLength={20} />
                </Field>
                <Field label={t("edit.postalCode")} htmlFor="edit-postal">
                  <Input id="edit-postal" name="postalCode" defaultValue={editAddress?.postalCode ?? ""} dir="ltr" inputMode="numeric" maxLength={12} />
                </Field>
              </div>
            </fieldset>
            <Field label={t("edit.note")} htmlFor="edit-note">
              <Input id="edit-note" name="note" defaultValue={order.customerNote ?? ""} maxLength={1000} />
            </Field>
          </ActionForm>
        </Card>
      ) : null}
      {canCancel ? (
        <Card title={t("cancelTitle")} description={t("cancelHelp")}>
          <ActionForm action={cancelOrderAction} submitLabel={t("cancel")} submitVariant="outline" testId="admin-order-cancel" namespace="AdminOrders">
            <input type="hidden" name="orderNumber" value={order.orderNumber.toString()} />
            <Field label={t("reason")} htmlFor="cancel-reason">
              <Input id="cancel-reason" name="reason" required maxLength={500} />
            </Field>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
