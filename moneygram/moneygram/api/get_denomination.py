# import frappe

# @frappe.whitelist()
# def get_denomination(country):    
#     item_group = country
#     if not item_group:
#         frappe.throw("Item Group is required")
#     items = frappe.get_all(
#             "Item",
#             filters={"item_group": item_group},
#             fields=["name", "item_name"]
#         )

#     result = []
#     for item in items:
#         item_doc = frappe.get_doc("Item", item.name)
#         attributes = []
#         for attr in item_doc.attributes:
#             result.append({
#                 "item_code": item.name,
#                 "item_name": item.item_name,
#                 "attribute": attr.attribute,
#                 "value": attr.attribute_value
#             })

#     return result




# import frappe

# @frappe.whitelist()
# def get_denomination(country):
#     if not country:
#         frappe.throw("Country is required")

    
#     items = frappe.get_all(
#         "Item",
#         filters={"item_group": country},
#         fields=["name", "item_name"]
#     )

#     if not items:
#         return {}

#     notes = []
#     coins = []
#     notes_name = []
#     coins_name = []

#     for item in items:
#         item_doc = frappe.get_doc("Item", item.name)

#         denomination_value = None
#         item_type = None
        

#         for attr in item_doc.attributes:
#             if attr.attribute == "Banknotes":
#                 notes.append(attr.attribute_value)
#                 notes_name.append(item.name)

#             if attr.attribute == "Coin":  
#                 coins.append(attr.attribute_value)
#                 coins_name.append(item.name)



    
#     notes.sort(reverse=True)
#     coins.sort(reverse=True)

    
#     currency = frappe.db.get_value("Country", country, "default_currency") or ""

#     return {
#         country: {
#             "currency": currency,
#             "symbol": frappe.db.get_value("Currency", currency, "symbol") if currency else "",
#             "flag": "", 
#             "notes": notes,
#             "coins": coins,
#             "notes_name": notes_name,
#             "coins_name": coins_name,
#             "pickupNote": f"Available at partner branches in {country}"
#         }
#     }


import frappe
from frappe.utils import flt

@frappe.whitelist()
def get_denomination(country):
    if not country:
        frappe.throw("Country is required")

    from moneygram.currency_stock import enabled, CURRENCIES
    if enabled():
        code = next((c for c, group in CURRENCIES.items() if group == country), None)
        if not code:
            return {}
        return {country: {"currency": code, "symbol": code, "currency_amount_mode": True,
                          "notes": [{"value": 1, "name": code}], "coins": []}}

    items = frappe.get_all(
        "Item",
        filters={"item_group": country},
        fields=["name", "item_name", "custom_attribute_value"]
    )

    if not items:
        return {}

    notes = []
    coins = []

    for item in items:
        item_doc = frappe.get_doc("Item", item.name)

        for attr in item_doc.attributes:

            if attr.attribute == "Banknotes":
                notes.append({
                    "value": item.custom_attribute_value,
                    "name": item.name
                })

            if attr.attribute == "Coin":
                coins.append({
                    "value": item.custom_attribute_value,
                    "name": item.name
                })

    notes.sort(key=lambda x: x["value"], reverse=True)
    coins.sort(key=lambda x: x["value"], reverse=True)

    currency = frappe.db.get_value("Country", country, "default_currency") or ""
    symbol = frappe.db.get_value("Currency", currency, "symbol") if currency else ""

    return {
        country: {
            "currency": currency,
            "symbol": symbol,
            "flag": "",
            "notes": notes,
            "coins": coins,
            "pickupNote": f"Available at partner branches in {country}"
        }
    }


@frappe.whitelist()
def get_all_countries_stock(warehouse):
    if not warehouse:
        frappe.throw("Warehouse is required")

    from moneygram.currency_stock import enabled, stock
    if enabled():
        return {country: [{**r, "custom_attribute_value": 1, "warehouse": warehouse,
                           "total_currency_value": r["actual_qty"],
                           "stock_value": r["actual_qty"] * r["valuation_rate"]}
                          for r in group["notes"]] for country, group in stock(warehouse).items()}

    result = {}

    is_vault = bool(frappe.db.get_value("Warehouse", warehouse, "custom_is_vault"))
    branch_wh = None
    if is_vault:
        branch_wh = frappe.db.get_value("Warehouse", {"custom_vault_warehouse": warehouse, "disabled": 0}, "name")

    # Step 1: Get all countries
    countries = frappe.get_all("Country", fields=["name"])

    for country in countries:
        country_name = country.name

        # Step 2: Get items for that country
        items = frappe.get_all(
            "Item",
            filters={"item_group": country_name},
            fields=["name", "item_name", "custom_attribute_value"]
        )

        item_codes = []
        item_map = {}
        attr_value_map = {}

        # Step 3: Filter only Notes + Coins
        for item in items:
            item_doc = frappe.get_doc("Item", item.name)

            for attr in item_doc.attributes:
                if attr.attribute in ["Banknotes", "Coin"]:
                    item_codes.append(item.name)
                    item_map[item.name] = item.item_name
                    attr_val = flt(item.get("custom_attribute_value") or item_doc.get("custom_attribute_value") or 0)
                    attr_value_map[item.name] = attr_val

        if not item_codes:
            result[country_name] = []
            continue

        bins = frappe.get_all(
            "Bin",
            filters={
                "item_code": ["in", item_codes],
                "warehouse": warehouse
            },
            fields=["item_code", "warehouse", "actual_qty", "valuation_rate", "stock_value"]
        )

        stock_map = {b.item_code: b for b in bins}

        # If queried warehouse is a vault, fetch cash counter bins for authoritative valuation rates
        counter_stock_map = {}
        if is_vault and branch_wh:
            cbins = frappe.get_all(
                "Bin",
                filters={
                    "item_code": ["in", item_codes],
                    "warehouse": branch_wh
                },
                fields=["item_code", "warehouse", "actual_qty", "valuation_rate", "stock_value"]
            )
            counter_stock_map = {b.item_code: b for b in cbins}

        country_data = []

        for item_code in item_codes:
            bin_data = stock_map.get(item_code)
            attr_val = attr_value_map.get(item_code, 0.0)
            stock_qty = flt(bin_data.actual_qty if bin_data else 0)

            # Determine valuation rate (Cash Counter is the authority)
            val_rate = 0.0
            if is_vault:
                # In vault report: if stock is not available, no value will show
                if stock_qty > 0 and branch_wh:
                    c_bin = counter_stock_map.get(item_code)
                    if c_bin:
                        if flt(c_bin.actual_qty) > 0 and flt(c_bin.stock_value) > 0:
                            val_rate = flt(c_bin.stock_value) / flt(c_bin.actual_qty)
                        else:
                            val_rate = flt(c_bin.valuation_rate)
                    if not val_rate or val_rate <= 0:
                        val_rate = flt(bin_data.valuation_rate if bin_data else 0)
                else:
                    val_rate = 0.0
            else:
                if bin_data:
                    if flt(bin_data.actual_qty) > 0 and flt(bin_data.stock_value) > 0:
                        val_rate = flt(bin_data.stock_value) / flt(bin_data.actual_qty)
                    else:
                        val_rate = flt(bin_data.valuation_rate)

            # Fallback to item rate if 0 (only for non-vault cash counter)
            if not is_vault and (not val_rate or val_rate <= 0):
                val_rate = attr_val

            st_val = flt(stock_qty * val_rate) if stock_qty > 0 else 0.0

            country_data.append({
                "item_code": item_code,
                "item_name": item_map.get(item_code),
                "custom_attribute_value": attr_val,
                "total_currency_value": attr_val * stock_qty if stock_qty > 0 else 0.0,
                "warehouse": warehouse,
                "stock_qty": stock_qty,
                "valuation_rate": val_rate,
                "stock_value": st_val
            })

        result[country_name] = country_data

    return result
