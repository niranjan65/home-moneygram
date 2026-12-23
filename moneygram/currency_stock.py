  """Currency stock representation and atomic, valuation-preserving conversions."""
import hashlib
import json
from decimal import Decimal, InvalidOperation

import frappe
from frappe.utils import flt, cint

CURRENCIES = dict(zip(
    "AUD CAD CHF EUR FJD GBP HKD JPY KRW NZD PGK SGD TOP USD VUV WST XPF".split(),
    ["Australia", "Canada", "Switzerland", "Euro", "Fiji", "UK", "HongKong",
     "Japan", "Korea", "New Zealand", "Papua New Guinea", "Singapore", "Tonga",
     "USA", "Vanuatu", "Samoa", "French Pacific"],
))
## you can get this country from the system no need ot hardcode


def amount(value):
    try:
        result = Decimal(str(value or 0))
        if not result.is_finite() or result < 0:
            raise ValueError()
        return result
    except (InvalidOperation, ValueError):
        frappe.throw("Currency amounts must be finite, nonnegative numbers.")


def enabled():
    return bool(cint(frappe.db.get_single_value("App Configuration", "currency_amount_mode")))


@frappe.whitelist()
def get_mode():
    return {"enabled": enabled()}


def lock_mode():
    # Every stock ledger write and conversion uses the same transaction lock.
    frappe.db.sql("SELECT value FROM tabSingles WHERE doctype='App Configuration' "
                  "AND field='currency_amount_mode' FOR UPDATE")


def guard_ledger(doc, method=None):
    lock_mode()
    if getattr(frappe.flags, "currency_stock_conversion", False):
        return
    item = frappe.get_cached_doc("Item", doc.item_code)
    attrs = {a.attribute for a in item.attributes}
    qty = Decimal(str(doc.actual_qty or 0))
    if not qty.is_finite():
        frappe.throw("Stock quantity must be finite.")
    if item.stock_uom == "Unit" and "Currency Code" not in attrs and qty != qty.to_integral_value():
        frappe.throw("Physical item and denomination quantities must be whole numbers.")
    if "Currency Code" in attrs and qty != qty.quantize(Decimal("0.01")):
        frappe.throw("Currency amounts accept at most two decimal places.")
    if "Currency Code" in attrs and not enabled():
        frappe.throw("Currency amount stock is inactive. Refresh and use denomination stock.")
    if attrs.intersection({"Banknotes", "Coin"}) and enabled():
        frappe.throw("Denomination stock is inactive. Refresh and enter currency amounts.")


def stock(warehouse, country=None):
    result = {}
    for code, group in CURRENCIES.items():
        if country and group != country:
            continue
        b = frappe.db.get_value("Bin", {"warehouse": warehouse, "item_code": code},
                                ["actual_qty", "valuation_rate", "stock_value"], as_dict=True) or {}
        qty = flt(b.get("actual_qty"))
        result[group] = {
            "country": group, "currency": code, "currency_amount_mode": True,
            "symbol": frappe.db.get_value("Currency", code, "symbol") or code,
            "warehouse": warehouse, "coins": [], "total_notes_available": qty,
            "total_coins_available": 0,
            "notes": [{"item_code": code, "item_name": code, "value": 1,
                       "actual_qty": qty, "available_qty": max(0, qty),
                       "valuation_rate": flt(b.get("valuation_rate"))}],
        }
    return result


def _catalog():
    rows = frappe.db.sql("""SELECT DISTINCT i.name, i.item_group, i.custom_attribute_value
        FROM tabItem i INNER JOIN `tabItem Variant Attribute` a ON a.parent=i.name
        WHERE i.has_variants=0 AND a.attribute IN ('Banknotes','Coin')""", as_dict=True)
    return {r.name: r for r in rows if r.item_group in CURRENCIES.values()}


def _snapshot():
    catalog = _catalog()
    names = list(catalog) + list(CURRENCIES)
    bins = frappe.get_all("Bin", filters={"item_code": ["in", names]},
                          fields=["item_code", "warehouse", "actual_qty", "stock_value"],
                          order_by="warehouse,item_code")
    relevant = [b for b in bins if flt(b.actual_qty) or flt(b.stock_value)]
    token = hashlib.sha256(frappe.as_json(relevant).encode()).hexdigest()
    return catalog, relevant, token


def _require_admin():
    frappe.only_for("System Manager")


@frappe.whitelist()
def preview_conversion():
    _require_admin()
    catalog, bins, token = _snapshot()
    current = enabled()
    reverse = {v: k for k, v in CURRENCIES.items()}
    groups = {}
    for b in bins:
        if flt(b.actual_qty) < 0:
            frappe.throw(f"Reconcile negative stock before switching: {b.warehouse} / {b.item_code}")
        is_code = b.item_code in CURRENCIES
        if is_code != current:
            frappe.throw(f"Inactive stock has a balance: {b.warehouse} / {b.item_code}")
        code = b.item_code if is_code else reverse[catalog[b.item_code].item_group]
        face = Decimal(1) if is_code else amount(catalog[b.item_code].custom_attribute_value)
        if not face:
            frappe.throw(f"Missing denomination value: {b.item_code}")
        key = (b.warehouse, code)
        row = groups.setdefault(key, {"warehouse": b.warehouse, "currency": code,
                                     "balance": Decimal(0), "valuation": Decimal(0)})
        row["balance"] += amount(b.actual_qty) * face
        row["valuation"] += amount(b.stock_value)
    output = []
    for row in groups.values():
        row["balance"] = float(row["balance"])
        row["valuation"] = float(row["valuation"])
        row["denominations"] = [{"item_code": n, "value": flt(v.custom_attribute_value)}
            for n, v in catalog.items() if v.item_group == CURRENCIES[row["currency"]]]
        output.append(row)
    return {"enabled": current, "token": token, "balances": output}


def _entry(purpose, warehouse, rows, reference, source):
    company = frappe.db.get_value("Warehouse", warehouse, "company")
    entry = frappe.new_doc("Stock Entry")
    entry.stock_entry_type = purpose
    entry.company = company
    entry.remarks = (f"Currency stock mode conversion {reference}. {source}. "
                     f"Location: {warehouse}. {purpose}. "
                     + "; ".join(f"{r['item_code']}: {r['qty']}" for r in rows)
                     + f". Confirmed by {frappe.session.user}.")
    for row in rows:
        entry.append("items", {**row,
            "s_warehouse" if purpose == "Material Issue" else "t_warehouse": warehouse,
            "allow_zero_valuation_rate": 1})
    entry.insert(ignore_permissions=True)
    entry.submit()
    return entry


@frappe.whitelist()
def convert(token, counts=None):
    _require_admin()
    lock_mode()
    from moneygram.custom_pos.service import OPEN_STATUSES
    if frappe.db.exists("Custom POS Session", {"status": ["in", list(OPEN_STATUSES)]}):
        frappe.throw("Close all registers before switching currency stock mode.")
    preview = preview_conversion()
    if token != preview["token"]:
        frappe.throw("Stock changed. Reload the conversion preview and confirm the latest balances.")
    current = preview["enabled"]
    catalog, bins, _ = _snapshot()
    supplied = frappe.parse_json(counts or "[]")
    parsed = {}
    for r in supplied:
        key = (r.get("warehouse"), r.get("item_code"))
        if key in parsed or key[1] not in catalog:
            frappe.throw("Invalid or duplicate denomination count.")
        q = amount(r.get("qty"))
        if q != q.to_integral_value():
            frappe.throw("Denomination counts must be whole numbers.")
        parsed[key] = q
    if current:
        allowed = {(r["warehouse"], d["item_code"]) for r in preview["balances"] for d in r["denominations"]}
        if set(parsed) != allowed:
            frappe.throw("Confirm every denomination for every available location balance, including zero.")
        for r in preview["balances"]:
            total = sum(parsed[(r["warehouse"], d["item_code"])] * amount(d["value"]) for d in r["denominations"])
            if abs(total - amount(r["balance"])) > Decimal("0.000001"):
                frappe.throw(f"Counts do not match {r['warehouse']} / {r['currency']}: expected {r['balance']}.")
    reference = frappe.generate_hash(length=12)
    entries = []
    frappe.flags.currency_stock_conversion = True
    try:
        # Enable incoming items only inside this transaction; outgoing items stay usable until issued.
        for code in list(catalog) + list(CURRENCIES):
            frappe.db.set_value("Item", code, "disabled", 0, update_modified=False)
            frappe.clear_document_cache("Item", code)
        for r in preview["balances"]:
            if not r["balance"]:
                continue
            wh, code = r["warehouse"], r["currency"]
            source_rows = [{"item_code": b.item_code, "qty": flt(b.actual_qty)} for b in bins
                if b.warehouse == wh and (b.item_code == code if current else
                    b.item_code in catalog and catalog[b.item_code].item_group == CURRENCIES[code]) and flt(b.actual_qty)]
            issue = _entry("Material Issue", wh, source_rows, reference,
                           "Currency amounts to denominations" if current else "Denominations to currency amounts")
            value = sum(flt(x.amount) for x in issue.items)
            if current:
                receipts = [{"item_code": d["item_code"], "qty": float(parsed[(wh, d["item_code"])]),
                             "basic_rate": value / r["balance"] * d["value"]}
                            for d in r["denominations"] if parsed[(wh, d["item_code"])]]
            else:
                receipts = [{"item_code": code, "qty": r["balance"], "basic_rate": value / r["balance"]}]
            receipt = _entry("Material Receipt", wh, receipts, reference, f"Paired with {issue.name}")
            if abs(sum(flt(x.amount) for x in receipt.items) - value) > 0.01:
                frappe.throw("Conversion valuation does not balance; no stock changes were saved.")
            entries.append({"issue": issue.name, "receipt": receipt.name})
        for code in catalog:
            frappe.db.set_value("Item", code, "disabled", int(not current), update_modified=False)
        for code in CURRENCIES:
            frappe.db.set_value("Item", code, "disabled", int(current), update_modified=False)
        frappe.db.set_single_value("App Configuration", "currency_amount_mode", int(not current))
        frappe.get_doc("App Configuration").add_comment("Comment", f"Currency stock conversion {reference}: {frappe.as_json(entries)}")
        frappe.clear_cache()
        return {"enabled": not current, "reference": reference, "entries": entries}
    except Exception:
        frappe.db.rollback()
        raise
    finally:
        frappe.flags.currency_stock_conversion = False


def install():
    """Install the controlled switch; does not convert balances or activate the mode."""
    from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
    create_custom_fields({"App Configuration": [
        {"fieldname": "currency_stock_tab", "label": "Currency Stock", "fieldtype": "Tab Break"},
        {"fieldname": "currency_stock_section", "label": "Stock Entry Mode", "fieldtype": "Section Break", "insert_after": "currency_stock_tab"},
        {"fieldname": "currency_amount_mode", "label": "Currency Amount Mode", "fieldtype": "Check", "default": "0", "read_only": 1, "insert_after": "currency_stock_section"},
        {"fieldname": "currency_stock_controls", "fieldtype": "HTML", "insert_after": "currency_amount_mode"},
    ]})
    if frappe.db.get_single_value("App Configuration", "currency_amount_mode") is None:
        frappe.db.set_single_value("App Configuration", "currency_amount_mode", 0)
    frappe.db.set_value("UOM", "Unit", "must_be_whole_number", 0)
    for code in CURRENCIES:
        item = frappe.get_doc("Item", code)
        if not item.is_stock_item:
            item.is_stock_item = 1
            item.allow_negative_stock = 0
            item.custom_attribute_value = 1
            item.disabled = 0 if enabled() else 1
            item.save(ignore_permissions=True)
    frappe.clear_cache()


def validate_config(doc, method=None):
    previous = doc.get_doc_before_save()
    if previous and cint(previous.get("currency_amount_mode")) != cint(doc.get("currency_amount_mode")):
        frappe.throw("Use the currency stock conversion button to change this setting.")


def stock_entry_remarks(doc, method=None):
    details = "; ".join(f"{r.item_code}: {r.qty:g}, {r.s_warehouse or 'External'} to {r.t_warehouse or 'External'}" for r in doc.items)
    marker = "Stock movement details:"
    if marker not in (doc.remarks or ""):
        doc.remarks = f"{doc.remarks or doc.stock_entry_type or 'Stock movement'}\n{marker} {details}. Created by {frappe.session.user}."


def prepare_exchange(data):
    if not enabled():
        return
    direction = str(data.get("exchangeType") or "").upper()
    if direction not in ("BUY", "SELL"):
        frappe.throw("Select Buy or Sell Forex.")
    code = data.get("they_receive_currency_type") if direction == "BUY" else data.get("you_send_currency_type")
    if code not in CURRENCIES or code == "FJD":
        frappe.throw("Select a supported foreign currency.")
    warehouse = data.get("warehouse")
    price_list = ("Buying " if direction == "BUY" else "Selling ") + str(warehouse)
    rate = amount(frappe.db.get_value("Item Price", {"item_code": code, "price_list": price_list, "custom_warehouse": warehouse}, "price_list_rate"))
    if not rate:
        frappe.throw(f"Submit Currency Master Data for {warehouse}: {code} rate is missing.")
    foreign = amount(data.get("they_receive") if direction == "BUY" else data.get("send_amount"))
    local = amount(data.get("send_amount") if direction == "BUY" else data.get("they_receive"))
    if not foreign or not local or foreign != foreign.quantize(Decimal("0.01")):
        frappe.throw("Enter a positive currency amount with at most two decimals.")
    # Existing cash calculations round local cash to the nearest five cents.
    expected = (foreign * rate * 20).quantize(Decimal("1")) / 20
    if abs(local - expected) > Decimal("0.01"):
        frappe.throw("The location rate or amount changed. Refresh the exchange calculation before submitting.")
    data["denomination"] = [{"denomination": code, "qty": float(foreign)}]
    data["receiver__gets"] = [{"denomination": "FJD", "qty": float(local)}]
    data["exchange_rate"] = float(1 / rate)


def validate_exchange(doc):
    if not enabled():
        return
    if len(doc.denomination) != 1 or len(doc.receiver__gets) != 1:
        frappe.throw("Currency amount mode requires one foreign currency and one FJD amount.")
    foreign, local = doc.denomination[0], doc.receiver__gets[0]
    if foreign.denomination not in CURRENCIES or foreign.denomination == "FJD" or local.denomination != "FJD":
        frappe.throw("Invalid currency stock items. Refresh the exchange form.")
    rate = frappe.db.get_value("Item Price", {"item_code": foreign.denomination,
        "price_list": ("Buying " if doc.exchange_type == "BUY" else "Selling ") + doc.warehouse,
        "custom_warehouse": doc.warehouse}, "price_list_rate")
    expected = (amount(foreign.qty) * amount(rate) * 20).quantize(Decimal("1")) / 20
    if not rate or not amount(foreign.qty) or abs(amount(local.qty) - expected) > Decimal("0.01"):
        frappe.throw("Currency amounts do not match the current location rate.")
    local.amount = 1
    from moneygram.moneygram.api.stock_validation import assert_stock_available
    assert_stock_available(doc.warehouse, [local] if doc.exchange_type == "BUY" else [foreign])
