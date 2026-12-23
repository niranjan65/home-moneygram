import frappe


def get_denomination(item_code):
    value = frappe.db.get_value(
        "Item",
        item_code,
        "custom_attribute_value"
    )

    try:
        return float(value) if value else 0
    except:
        return 0

def update_item_prices(doc, method):
    warehouse = doc.location

    buying_price_name = "Buying " + warehouse
    selling_price_name = "Selling " + warehouse
    # buying price list update
    buying_Price_list_value = frappe.db.get_value("Price List", filters={"custom_warehouse": warehouse, "name": buying_price_name}, fieldname="name")
    if buying_Price_list_value:
        frappe.db.set_value("Price List", buying_Price_list_value, {"buying": 1, "selling": 0}, update_modified=False)
    else:
        Price_list_creation = frappe.get_doc({
            "doctype": "Price List",
            "price_list_name": buying_price_name,
            "custom_warehouse": warehouse,
            "currency": "FJD",
            "buying": 1,
            "selling": 0
        })
        Price_list_creation.insert()

    # selling price list
    selling_Price_list_value = frappe.db.get_value("Price List", filters={"custom_warehouse": warehouse, "name": selling_price_name}, fieldname="name")
    if selling_Price_list_value:
        frappe.db.set_value("Price List", selling_Price_list_value, {"buying": 0, "selling": 1}, update_modified=False)
    else:
        Price_list_creation = frappe.get_doc({
            "doctype": "Price List",
            "price_list_name": selling_price_name,
            "custom_warehouse": warehouse,
            "currency": "FJD",
            "buying": 0,
            "selling": 1
        })
        Price_list_creation.insert()

    settings_doc = frappe.get_doc('App Configuration')

    for row in doc.table_luxr:
        if not row.currency_name or not row.country:
            continue

        from moneygram.currency_stock import CURRENCIES
        code = next((code for code, country in CURRENCIES.items() if country == row.country), None)
        if code:
            if not row.buying_price or row.buying_price <= 0 or not row.selling_price or row.selling_price <= 0:
                frappe.throw(f"Buying and selling rates must be positive for {code}.")
            update_price(code, buying_price_name, warehouse, 1 / row.buying_price, is_buying=True)
            update_price(code, selling_price_name, warehouse, 1 / row.selling_price, is_buying=False)

        # item group er sathe link ache country te, tai item group er basis e item filter korechi
        items = frappe.get_all(
            "Item",
            filters={
                "item_group": row.country,
                "disabled": 0
            },
            fields=["name"]
        )

        for item in items:
            if item.name in CURRENCIES:
                continue
            denomination = get_denomination(item.name)

            if denomination <= 0:
                continue

            buying_price = denomination / (row.buying_price or 0)
            selling_price = denomination / (row.selling_price or 0)
            
            # -------- BUYING --------
            update_price(
                item.name,
                buying_price_name,
                warehouse,
                buying_price,
                is_buying=True
            )

            # -------- SELLING --------
            update_price(
                item.name,
                selling_price_name,
                warehouse,
                selling_price,
                is_buying=False
            )

def update_price(item_code, price_list, warehouse, price, is_buying=False):

    # Get default UOM (VERY IMPORTANT)
    uom = frappe.db.get_value("Item", item_code, "stock_uom")
    currency = frappe.db.get_value("Price List", price_list, "currency") or "FJD"
    buying_flag = 1 if is_buying else 0
    selling_flag = 0 if is_buying else 1

    existing = frappe.db.get_value(
        "Item Price",
        {
            "item_code": item_code,
            "price_list": price_list
        },
        "name"
    )
    if existing:
        frappe.db.set_value(
            "Item Price",
            existing,
            {
                "price_list_rate": price,
                "buying": buying_flag,
                "selling": selling_flag
            }
        )

    else:
        doc = frappe.get_doc({
            "doctype": "Item Price",
            "item_code": item_code,
            "price_list": price_list,
            "price_list_rate": price,
            "custom_warehouse": warehouse,
            "uom": uom,
            "currency": currency,
            "buying": buying_flag,
            "selling": selling_flag
        })

        doc.insert()


