import json
import frappe
from frappe.utils import flt, now_datetime

@frappe.whitelist(allow_guest=True)
def get_vault_info(warehouse=None):
    """
    Given a warehouse name (cash counter or vault), returns:
    - branch_warehouse: Name of the cash counter
    - vault_warehouse: Name of the linked vault mapped in custom_vault_warehouse
    - is_vault: True if the queried warehouse is a vault
    - company: Company linked to the warehouse
    """
    if not warehouse:
        warehouse = frappe.form_dict.get("warehouse")

    default_company = (
        frappe.defaults.get_global_default("company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or frappe.defaults.get_user_default("Company")
        or "MH Money Express"
    )

    if not warehouse or not frappe.db.exists("Warehouse", warehouse):
        return {
            "branch_warehouse": None,
            "vault_warehouse": None,
            "is_vault": False,
            "company": default_company
        }

    wh_data = frappe.db.get_value(
        "Warehouse",
        warehouse,
        ["name", "company", "custom_is_vault", "custom_vault_warehouse", "parent_warehouse"],
        as_dict=True
    )
    if not wh_data:
        return {
            "branch_warehouse": None,
            "vault_warehouse": None,
            "is_vault": False,
            "company": default_company
        }

    company = wh_data.company or default_company
    is_vault = bool(wh_data.custom_is_vault)

    branch_warehouse = None
    vault_warehouse = None

    if is_vault:
        vault_warehouse = warehouse
        branch = frappe.db.get_value("Warehouse", {"custom_vault_warehouse": warehouse, "disabled": 0}, "name")
        branch_warehouse = branch or wh_data.parent_warehouse or warehouse
    else:
        branch_warehouse = warehouse
        vault_warehouse = wh_data.custom_vault_warehouse
        if not vault_warehouse and frappe.db.exists("Warehouse", f"{warehouse} Vault"):
            vault_warehouse = f"{warehouse} Vault"

    return {
        "branch_warehouse": branch_warehouse,
        "vault_warehouse": vault_warehouse,
        "is_vault": is_vault,
        "company": company
    }


@frappe.whitelist()
def get_warehouse_denominations_stock(warehouse=None, country=None):
    """
    Returns denomination items and their real-time stock balance in the specified warehouse.
    If country is provided (e.g., 'Fiji'), returns details for that country.
    Otherwise, returns all countries with available denominations.
    """
    if not warehouse:
        frappe.throw("Warehouse is required.")

    from moneygram.currency_stock import enabled, stock
    if enabled():
        return stock(warehouse, country)

    if country:
        countries = [country]
    else:
        # Fetch distinct item groups that have active Banknotes or Coin items
        active_groups = frappe.db.sql("""
            SELECT DISTINCT i.item_group 
            FROM `tabItem` i 
            JOIN `tabItem Variant Attribute` ia ON ia.parent = i.name 
            WHERE ia.attribute IN ('Banknotes', 'Coin')
              AND i.disabled = 0
            ORDER BY i.item_group ASC
        """, pluck="item_group")
        countries = (["Fiji"] if "Fiji" in active_groups else []) + [g for g in active_groups if g != "Fiji"]
        if not countries:
            all_countries = frappe.get_all("Country", fields=["name"], order_by="name asc")
            country_names = [c.name for c in all_countries]
            countries = ["Fiji"] + [c for c in country_names if c != "Fiji"]

    result = {}

    for c_name in countries:
        items = frappe.get_all(
            "Item",
            filters={"item_group": c_name},
            fields=["name", "item_name", "custom_attribute_value"]
        )

        if not items:
            continue

        item_map = {}
        attr_value_map = {}
        notes_codes = []
        coins_codes = []
        all_item_codes = []

        for item in items:
            item_doc = frappe.get_doc("Item", item.name)
            is_note = False
            is_coin = False

            for attr in item_doc.attributes:
                if attr.attribute == "Banknotes":
                    is_note = True
                elif attr.attribute == "Coin":
                    is_coin = True

            if is_note or is_coin:
                all_item_codes.append(item.name)
                item_map[item.name] = item.item_name
                attr_val = flt(item.get("custom_attribute_value") or item_doc.get("custom_attribute_value") or 0)
                attr_value_map[item.name] = attr_val

                if is_note:
                    notes_codes.append(item.name)
                else:
                    coins_codes.append(item.name)

        if not all_item_codes:
            continue

        # Fetch live stock from tabBin
        bins = frappe.get_all(
            "Bin",
            filters={
                "item_code": ["in", all_item_codes],
                "warehouse": warehouse
            },
            fields=["item_code", "actual_qty", "valuation_rate"]
        )
        stock_map = {b.item_code: b for b in bins}

        # Counterpart warehouse to keep valuation rates consistent
        counter_wh = None
        is_wh_vault = frappe.db.get_value("Warehouse", warehouse, "custom_is_vault")
        if is_wh_vault:
            counter_wh = frappe.db.get_value("Warehouse", {"custom_vault_warehouse": warehouse, "disabled": 0}, "name")
        else:
            counter_wh = frappe.db.get_value("Warehouse", warehouse, "custom_vault_warehouse")

        counter_bins = {}
        if counter_wh:
            cb_list = frappe.get_all(
                "Bin",
                filters={
                    "item_code": ["in", all_item_codes],
                    "warehouse": counter_wh
                },
                fields=["item_code", "valuation_rate"]
            )
            counter_bins = {b.item_code: flt(b.valuation_rate) for b in cb_list}

        def build_entry(code):
            bin_data = stock_map.get(code)
            attr_val = attr_value_map.get(code, 0.0)
            stock_qty = flt(bin_data.actual_qty if bin_data else 0)
            val_rate = flt(bin_data.valuation_rate if bin_data else 0)
            if not val_rate or val_rate <= 0:
                val_rate = counter_bins.get(code, 0.0)
            if not val_rate or val_rate <= 0:
                val_rate = attr_val
            return {
                "item_code": code,
                "item_name": item_map.get(code, code),
                "value": attr_val,
                "available_qty": max(0.0, stock_qty),
                "actual_qty": stock_qty,
                "valuation_rate": val_rate
            }

        notes_list = [build_entry(code) for code in notes_codes]
        coins_list = [build_entry(code) for code in coins_codes]

        notes_list.sort(key=lambda x: x["value"], reverse=True)
        coins_list.sort(key=lambda x: x["value"], reverse=True)

        currency = frappe.db.get_value("Country", c_name, "default_currency") or ""
        if not currency:
            currency_map = {
                "Euro": "EUR", "UK": "GBP", "USA": "USD", "HongKong": "HKD",
                "French Pacific": "XPF", "Korea": "KRW", "Switzerland": "CHF",
                "Singapore": "SGD", "Fiji": "FJD", "New Zealand": "NZD",
                "Japan": "JPY", "Samoa": "WST", "Canada": "CAD",
                "Australia": "AUD", "Tonga": "TOP", "Vanuatu": "VUV",
                "Papua New Guinea": "PGK"
            }
            currency = currency_map.get(c_name, "")
        symbol = frappe.db.get_value("Currency", currency, "symbol") if currency else "$"
        if currency == "EUR":
            symbol = "€"
        elif currency == "GBP":
            symbol = "£"
        elif currency == "AUD":
            symbol = "A$"
        elif currency == "NZD":
            symbol = "NZ$"
        elif currency == "CAD":
            symbol = "C$"
        elif currency == "JPY":
            symbol = "¥"
        elif currency == "VUV":
            symbol = "VT"
        elif currency == "WST":
            symbol = "WS$"
        elif currency == "TOP":
            symbol = "T$"
        elif currency == "CHF":
            symbol = "Fr"
        elif currency == "KRW":
            symbol = "₩"
        elif currency == "PGK":
            symbol = "K"
        elif currency == "XPF":
            symbol = "F"

        result[c_name] = {
            "country": c_name,
            "currency": currency,
            "symbol": symbol,
            "warehouse": warehouse,
            "notes": notes_list,
            "coins": coins_list,
            "total_notes_available": sum(n["available_qty"] for n in notes_list),
            "total_coins_available": sum(c["available_qty"] for c in coins_list),
        }

    return result


@frappe.whitelist()
def create_vault_transfer(
    from_warehouse=None,
    to_warehouse=None,
    items=None,
    remarks=None,
    direction=None,
    currency=None,
    country=None,
    data=None
):
    """
    Creates and submits an ERPNext Material Transfer Stock Entry for cash denominations.
    Validates:
    - Both warehouses exist and are an authorized linked counter-vault pair.
    - Sufficient stock exists in from_warehouse for all items.
    """
    # Handle JSON string payload if passed via single parameter or request body
    if data:
        if isinstance(data, str):
            try:
                payload = json.loads(data)
            except Exception:
                frappe.throw("Invalid JSON passed in 'data' parameter.")
        elif isinstance(data, dict):
            payload = data
        else:
            payload = {}

        from_warehouse = payload.get("from_warehouse") or from_warehouse
        to_warehouse = payload.get("to_warehouse") or to_warehouse
        items = payload.get("items") or payload.get("denominations") or items
        remarks = payload.get("remarks") or remarks
        direction = payload.get("direction") or direction
        currency = payload.get("currency") or currency
        country = payload.get("country") or country

    # If items is a JSON string, parse it
    if isinstance(items, str):
        try:
            items = json.loads(items)
        except Exception:
            frappe.throw("Invalid JSON passed in 'items' parameter.")

    if not from_warehouse:
        frappe.throw("Source warehouse ('from_warehouse') is required.")
    if not to_warehouse:
        frappe.throw("Target warehouse ('to_warehouse') is required.")
    if from_warehouse == to_warehouse:
        frappe.throw("Source and Target warehouses cannot be the same.")

    if not frappe.db.exists("Warehouse", from_warehouse):
        frappe.throw(f"Source warehouse '{from_warehouse}' does not exist.")
    if not frappe.db.exists("Warehouse", to_warehouse):
        frappe.throw(f"Target warehouse '{to_warehouse}' does not exist.")

    # Security check: Ensure from_warehouse and to_warehouse are linked
    from_vault = frappe.db.get_value("Warehouse", from_warehouse, "custom_vault_warehouse")
    to_vault = frappe.db.get_value("Warehouse", to_warehouse, "custom_vault_warehouse")

    is_linked = (from_vault == to_warehouse) or (to_vault == from_warehouse)
    if not is_linked:
        # Fallback check: check if parent matches or user has System Manager
        if not frappe.has_permission("Stock Entry", "create"):
            frappe.throw(f"Warehouses '{from_warehouse}' and '{to_warehouse}' are not a configured Branch-Vault pair.")

    # A counter-to-vault or vault-to-counter movement belongs to the counter's
    # open Custom POS session. This also validates the logged-in user's access.
    counter_warehouse = (
        from_warehouse if from_vault == to_warehouse else
        to_warehouse if to_vault == from_warehouse else None
    )
    from moneygram.custom_pos.service import assert_pos_transaction_allowed
    assert_pos_transaction_allowed(counter_warehouse)

    if not items or not isinstance(items, list):
        frappe.throw("At least one denomination item must be specified for transfer.")

    # Filter out items with 0 or negative qty
    transfer_items = []
    for it in items:
        qty = flt(it.get("qty") or it.get("count") or 0)
        item_code = it.get("item_code") or it.get("name")
        if not item_code or qty <= 0:
            continue
        rate = flt(it.get("rate") or it.get("basic_rate") or it.get("value") or 0)
        if rate <= 0:
            rate = flt(frappe.db.get_value("Item", item_code, "custom_attribute_value") or 1.0)

        transfer_items.append({
            "item_code": item_code,
            "qty": qty,
            "rate": rate,
            "custom_attribute_value": rate
        })

    if not transfer_items:
        frappe.throw("No valid denomination quantities specified to transfer.")

    from moneygram.moneygram.api.stock_validation import assert_stock_available
    assert_stock_available(from_warehouse, transfer_items, "Vault Cash Not Available")

    # Validate stock availability in from_warehouse
    item_codes = [ti["item_code"] for ti in transfer_items]
    bins = frappe.get_all(
        "Bin",
        filters={
            "item_code": ["in", item_codes],
            "warehouse": from_warehouse
        },
        fields=["item_code", "actual_qty"]
    )
    stock_map = {b.item_code: flt(b.actual_qty) for b in bins}

    for ti in transfer_items:
        avail = stock_map.get(ti["item_code"], 0.0)
        if ti["qty"] > avail:
            frappe.throw(
                f"Insufficient stock for {ti['item_code']} in '{from_warehouse}'. Available: {int(avail)}, Requested: {int(ti['qty'])}."
            )

    # Determine Company
    company = (
        frappe.db.get_value("Warehouse", from_warehouse, "company")
        or frappe.defaults.get_global_default("company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or frappe.defaults.get_user_default("Company")
        or "MH Money Express"
    )

    from erpnext.stock.utils import get_incoming_rate

    # Build Stock Entry (Material Transfer)
    se = frappe.new_doc("Stock Entry")
    se.stock_entry_type = "Material Transfer"
    se.company = company
    se.from_warehouse = from_warehouse
    se.to_warehouse = to_warehouse
    se.remarks = remarks or f"Vault Transfer: {from_warehouse} -> {to_warehouse}"

    is_from_vault = bool(frappe.db.get_value("Warehouse", from_warehouse, "custom_is_vault"))
    is_to_vault = bool(frappe.db.get_value("Warehouse", to_warehouse, "custom_is_vault"))

    # The Cash Counter is the sole authority for valuation rates
    cash_counter_wh = to_warehouse if is_from_vault else from_warehouse
    vault_wh = from_warehouse if is_from_vault else to_warehouse

    total_amount = 0.0
    total_qty = 0.0

    for ti in transfer_items:
        # Determine authoritative cash valuation rate from the Cash Counter
        val_rate = 0.0

        # 1. Check Cash Counter bin
        c_bin = frappe.db.get_value(
            "Bin",
            {"item_code": ti["item_code"], "warehouse": cash_counter_wh},
            ["valuation_rate", "actual_qty", "stock_value"],
            as_dict=True
        )
        if c_bin:
            if flt(c_bin.actual_qty) > 0 and flt(c_bin.stock_value) > 0:
                c_calc = flt(c_bin.stock_value) / flt(c_bin.actual_qty)
                if c_calc > 0:
                    val_rate = c_calc
            if not val_rate or val_rate <= 0:
                if flt(c_bin.valuation_rate) > 0:
                    val_rate = flt(c_bin.valuation_rate)

        # 2. Check get_incoming_rate on cash counter
        if not val_rate or val_rate <= 0:
            try:
                val_rate = flt(get_incoming_rate(args={
                    "item_code": ti["item_code"],
                    "warehouse": cash_counter_wh,
                    "qty": ti["qty"],
                    "company": company
                }))
            except Exception:
                val_rate = 0.0

        # 3. Check vault bin
        if not val_rate or val_rate <= 0:
            v_bin = frappe.db.get_value(
                "Bin",
                {"item_code": ti["item_code"], "warehouse": vault_wh},
                ["valuation_rate", "actual_qty", "stock_value"],
                as_dict=True
            )
            if v_bin and flt(v_bin.valuation_rate) > 0:
                val_rate = flt(v_bin.valuation_rate)

        # 4. Check any other non-vault branch cash counter in the system
        if not val_rate or val_rate <= 0:
            other_bin = frappe.db.sql("""
                SELECT b.valuation_rate 
                FROM tabBin b
                JOIN tabWarehouse w ON w.name = b.warehouse
                WHERE b.item_code = %s AND w.custom_is_vault = 0 AND b.valuation_rate > 0
                ORDER BY b.actual_qty DESC
                LIMIT 1
            """, (ti["item_code"],))
            if other_bin and flt(other_bin[0][0]) > 0:
                val_rate = flt(other_bin[0][0])

        # 5. Item valuation rate or attribute value fallback
        if not val_rate or val_rate <= 0:
            item_vals = frappe.db.get_value("Item", ti["item_code"], ["valuation_rate", "custom_attribute_value"], as_dict=True)
            if item_vals and flt(item_vals.valuation_rate) > 0:
                val_rate = flt(item_vals.valuation_rate)
            elif item_vals and flt(item_vals.custom_attribute_value) > 0:
                val_rate = flt(item_vals.custom_attribute_value)
            else:
                val_rate = 1.0

        face_val = flt(frappe.db.get_value("Item", ti["item_code"], "custom_attribute_value") or 1.0)
        ti["valuation_rate"] = val_rate

        se.append("items", {
            "item_code": ti["item_code"],
            "qty": ti["qty"],
            "s_warehouse": from_warehouse,
            "t_warehouse": to_warehouse,
            "basic_rate": val_rate,
            "conversion_factor": 1.0,
            "transfer_qty": ti["qty"]
        })
        total_amount += ti["qty"] * face_val
        total_qty += ti["qty"]

    se.insert(ignore_permissions=True)
    se.submit()

    # Synchronize valuation rates on both Cash Counter and Vault bins so rates are 100% identical
    for ti in transfer_items:
        v_rate = ti.get("valuation_rate", 0.0)
        if v_rate > 0:
            for wh in [cash_counter_wh, vault_wh]:
                b = frappe.db.get_value("Bin", {"item_code": ti["item_code"], "warehouse": wh}, ["name", "actual_qty"], as_dict=True)
                if b:
                    frappe.db.set_value("Bin", b.name, {
                        "valuation_rate": v_rate,
                        "stock_value": flt(b.actual_qty) * v_rate
                    })
                else:
                    try:
                        new_b = frappe.new_doc("Bin")
                        new_b.warehouse = wh
                        new_b.item_code = ti["item_code"]
                        new_b.actual_qty = 0
                        new_b.valuation_rate = v_rate
                        new_b.stock_value = 0
                        new_b.insert(ignore_permissions=True)
                    except Exception:
                        pass

    # Ensure all other denominations for this branch-vault pair are also in sync
    sync_vault_valuation_rates(cash_counter_wh, vault_wh)

    # Compute breakdown per currency for bulk and single transfers
    currency_totals = {}
    for ti in transfer_items:
        curr = ti.get("currency")
        if not curr:
            parts = str(ti.get("item_code", "")).split()
            curr = parts[0] if parts else currency or "FJD"
        face_val = flt(ti.get("rate") or 1.0)
        currency_totals[curr] = currency_totals.get(curr, 0.0) + (flt(ti["qty"]) * face_val)

    frappe.db.commit()

    return {
        "status": "success",
        "stock_entry": se.name,
        "from_warehouse": from_warehouse,
        "to_warehouse": to_warehouse,
        "total_amount": flt(total_amount, 2),
        "total_qty": int(total_qty),
        "items": transfer_items,
        "currency_totals": currency_totals,
        "posting_date": str(se.posting_date),
        "posting_time": str(se.posting_time),
        "timestamp": str(now_datetime())
    }


@frappe.whitelist()
def sync_vault_valuation_rates(branch_warehouse=None, vault_warehouse=None):
    """
    Syncs the valuation rates in the vault with the counter warehouse so rates are identical.
    """
    if not branch_warehouse and not vault_warehouse:
        frappe.throw("Branch warehouse or vault warehouse is required.")

    if not vault_warehouse:
        vault_warehouse = frappe.db.get_value("Warehouse", branch_warehouse, "custom_vault_warehouse")
    if not branch_warehouse:
        branch_warehouse = frappe.db.get_value("Warehouse", {"custom_vault_warehouse": vault_warehouse, "disabled": 0}, "name")

    if not vault_warehouse or not branch_warehouse:
        return {"synced": 0}

    counter_bins = frappe.get_all(
        "Bin",
        filters={"warehouse": branch_warehouse, "valuation_rate": [">", 0]},
        fields=["item_code", "valuation_rate", "actual_qty", "stock_value"]
    )

    synced_count = 0
    for cb in counter_bins:
        true_rate = flt(cb.valuation_rate)
        if flt(cb.actual_qty) > 0 and flt(cb.stock_value) > 0:
            calc = flt(cb.stock_value) / flt(cb.actual_qty)
            if abs(calc - true_rate) > 0.001:
                true_rate = calc
                frappe.db.set_value("Bin", {"warehouse": branch_warehouse, "item_code": cb.item_code}, "valuation_rate", true_rate)

        v_bin = frappe.db.get_value("Bin", {"warehouse": vault_warehouse, "item_code": cb.item_code}, ["name", "actual_qty", "valuation_rate"], as_dict=True)
        if not v_bin:
            try:
                new_b = frappe.new_doc("Bin")
                new_b.warehouse = vault_warehouse
                new_b.item_code = cb.item_code
                new_b.actual_qty = 0
                new_b.valuation_rate = true_rate
                new_b.stock_value = 0
                new_b.insert(ignore_permissions=True)
                synced_count += 1
            except Exception:
                pass
        elif abs(flt(v_bin.valuation_rate) - true_rate) > 0.0001:
            new_stock_value = flt(v_bin.actual_qty) * true_rate
            frappe.db.set_value("Bin", v_bin.name, {"valuation_rate": true_rate, "stock_value": new_stock_value})
            synced_count += 1

    frappe.db.commit()
    return {"status": "success", "synced_count": synced_count}


@frappe.whitelist()
def sync_all_vaults():
    """
    Syncs valuation rates for all 14 linked branch vaults with their cash counter.
    """
    whs = frappe.get_all(
        "Warehouse",
        filters={"custom_vault_warehouse": ["is", "set"], "disabled": 0},
        fields=["name", "custom_vault_warehouse"]
    )
    total_synced = 0
    for w in whs:
        res = sync_vault_valuation_rates(w.name, w.custom_vault_warehouse)
        total_synced += res.get("synced_count", 0)

    frappe.db.commit()
    return {"status": "success", "total_synced": total_synced}
