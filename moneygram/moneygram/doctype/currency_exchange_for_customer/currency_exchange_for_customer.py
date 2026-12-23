# Copyright (c) 2026, Abhirup Singha and contributors
# For license information, please see license.txt

import base64
import os
import re

import frappe
from frappe.model.document import Document
from frappe.utils import escape_html, flt
from frappe.utils.pdf import get_pdf
from erpnext.accounts.doctype.payment_entry.payment_entry import (
    get_payment_entry
)


from moneygram.document_uploads import sync_documents


class CurrencyExchangeForCustomer(Document):

    def get_rbf_payload(self):
        """Build RBF input from the saved exchange document, not browser totals."""
        local_amount = flt(getattr(self, "rbf_fjd_equivalent", 0))
        if not local_amount:
            local_amount = flt(self.total_foreign_currency if self.exchange_type == "BUY" else self.receiver_gets)
        return {
            "transaction_type": "MONEY_EXCHANGE",
            "transaction_direction": str(self.exchange_type or "").upper(),
            "transaction_name": self.name,
            "application_reference": self.name,
            "customer_id": self.customer_id,
            "local_currency": "FJD",
            "local_amount": local_amount,
            "fjd_equivalent": local_amount,
            "rbf_purpose": getattr(self, "rbf_purpose", None),
            "source_of_funds": getattr(self, "rbf_source_of_funds", None),
            "nationality": getattr(self, "rbf_nationality", None),
            "nationality_type": getattr(self, "rbf_nationality_type", None),
            "other_nationality": getattr(self, "rbf_other_nationality", None),
            "residency_status": getattr(self, "rbf_residency_status", None),
            "rbf_documents": getattr(self, "rbf_documents_json", None) or "[]",
            "rbf_approval": getattr(self, "rbf_approval", None),
            "beneficiary_id": getattr(self, "rbf_beneficiary_reference", None),
            "student_id": getattr(self, "rbf_student_reference", None),
            "family_reference": getattr(self, "rbf_family_reference", None),
            "invoice_reference": getattr(self, "rbf_invoice_reference", None),
            "departure_date": getattr(self, "travel_date", None),
            "passport_endorsement_completed": getattr(self, "passport_endorsement_completed", 0),
            "tf_form_reference": getattr(self, "tf_form_reference", None),
            "imported_funds_available_fjd": getattr(self, "imported_funds_available_fjd", None),
        }

    def validate(self):
        from moneygram.custom_pos.service import assert_pos_transaction_allowed
        custom_pos_session = assert_pos_transaction_allowed(self.warehouse)
        if custom_pos_session:
            self.custom_pos_session = custom_pos_session
        sync_documents(self)

        if self.customer_id:
            cust_group = frappe.db.get_value("Customer", self.customer_id, "customer_group")
            if cust_group in ("Warehouse Branch", "Warehouse Vault"):
                frappe.throw(
                    f"Customer {self.customer_id} belongs to '{cust_group}' and cannot be used for Currency Exchange.",
                    title="Invalid Customer Group"
                )

        # Validate that Warehouse has a mapped Cash Account before saving/submitting
        if self.warehouse:
            from moneygram.moneygram.api.app_configuration import get_cash_account_for_warehouse
            get_cash_account_for_warehouse(self.warehouse, throw_if_missing=True)
        else:
            frappe.throw("Warehouse is required for Currency Exchange.", title="Warehouse Missing")

    def before_save(self):

        if self.receiver__gets:

            for row in self.receiver__gets:

                item_valuation_rate = (
                    frappe.db.get_value(
                        "Item",
                        row.denomination,
                        "valuation_rate"
                    ) or 0
                )

                if row.amount != item_valuation_rate:
                    row.amount = item_valuation_rate

    def before_submit(self):
        from moneygram.currency_stock import validate_exchange
        validate_exchange(self)
        # This second gate protects standard REST/Desk submissions that do not
        # pass through create_currency_exchange().
        from moneygram.custom_pos.service import assert_pos_transaction_allowed
        custom_pos_session = assert_pos_transaction_allowed(self.warehouse)
        if custom_pos_session:
            self.custom_pos_session = custom_pos_session
        from moneygram.sanctions.service import assert_transaction_clear
        sanctions_result = assert_transaction_clear(
            self.customer_id,
            acknowledged_references=getattr(self, "sanctions_acknowledged_references", None),
        )
        self.sanctions_screening_status = sanctions_result.get("status")
        self.sanctions_acknowledged_references = frappe.as_json(sanctions_result.get("acknowledged_references") or [])
        self.sanctions_acknowledged_by = sanctions_result.get("acknowledged_by")

        # Validate the authoritative local FJD value saved on this exchange
        # before any invoice, payment or stock document is generated.
        from moneygram.rbf.service import assert_compliant
        rbf_result = assert_compliant(self.get_rbf_payload())
        self.rbf_fjd_equivalent = rbf_result.get("fjd_equivalent") or rbf_result.get("transaction_amount")

        if self.exchange_type == "BUY":
            if not getattr(self, "purchase_invoice_number", None):
                create_purchase_invoice_from_exchange(self)
        else:
            if not self.sales_invoice_number:
                create_sales_invoice_from_exchange(self)

    def on_submit(self):

        from moneygram.rbf.service import assert_compliant, record_assessment, record_transaction_documents, reserve_allowance
        rbf_payload = self.get_rbf_payload()
        rbf_result = assert_compliant(rbf_payload)
        if rbf_result.get("applicable"):
            record_assessment(rbf_payload, rbf_result, self.doctype, self.name)
            record_transaction_documents(rbf_payload, rbf_result, self.doctype, self.name)
            reserve_allowance(rbf_payload, rbf_result, self.doctype, self.name)

        if self.receiver_mailid:
            try:
                frappe.enqueue(
                    "moneygram.moneygram.doctype.currency_exchange_for_customer.currency_exchange_for_customer.send_thermal_receipt_email_job",
                    docname=self.name,
                    queue="short",
                    enqueue_after_commit=True
                )
            except Exception:
                frappe.log_error(
                    frappe.get_traceback(),
                    f"Receipt email enqueue failed for {self.name}"
                )



@frappe.whitelist()
def get_item_rate(item_code, price_list):

    return frappe.db.get_value(
        "Item Price",
        {
            "item_code": item_code,
            "price_list": price_list
        },
        "price_list_rate"
    ) or 0



@frappe.whitelist()
def create_sales_invoice_from_exchange(self):
    if self.exchange_type == "BUY":
        return create_purchase_invoice_from_exchange(self)

    selling_price_name = "Selling " + self.warehouse

    if not self.denomination:
        frappe.throw("No denomination rows found")

    company = (
        frappe.defaults.get_user_default("Company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or "MMEL"
    )

    # ---------------------------------------------------
    # 1. Create Sales Invoice (update_stock = 1 issues foreign currency)
    # ---------------------------------------------------
    si = frappe.new_doc("Sales Invoice")
    si.naming_series = "CX-.#####"
    si.customer = self.customer_id
    si.custom_customer_full_name = self.customer_full_name
    si.company = company
    si.update_stock = 1
    si.set_warehouse = self.warehouse
    si.due_date = si.posting_date
    si.mode_of_payment = "Cash"
    si.custom_currency_exchange_id = self.name
    if getattr(self, "remarks", None):
        si.remarks = self.remarks

    si.selling_price_list = selling_price_name

    items = []
    for row in self.denomination:
        if not row.denomination or not row.qty:
            continue

        rate = get_item_rate(row.denomination, selling_price_name)
        if not rate:
            if row.amount and float(row.qty):
                rate = float(row.amount) / float(row.qty)
            elif row.amount:
                rate = float(row.amount)
            else:
                rate = frappe.db.get_value("Item", row.denomination, "valuation_rate") or 0

        if not rate:
            frappe.throw(f"No price found for Item {row.denomination} in {selling_price_name}")

        items.append({
            "item_code": row.denomination,
            "qty": float(row.qty),
            "rate": rate,
            "warehouse": self.warehouse
        })

    si.set("items", items)
    si.flags.ignore_permissions = True
    si.save(ignore_permissions=True)
    si.flags.ignore_permissions = True
    si.submit()

    # ---------------------------------------------------
    # 2. Resolve Cash Account
    # ---------------------------------------------------
    from moneygram.moneygram.api.app_configuration import get_cash_account_for_warehouse
    cash_account = get_cash_account_for_warehouse(self.warehouse)

    # ---------------------------------------------------
    # 3. Create Material Receipt for local currency cash received from customer
    # ---------------------------------------------------
    receipt_entry = create_stock_entry_for_sell(
        self,
        si.name,
        cash_account=cash_account
    )

    # ---------------------------------------------------
    # 4. Create Payment Entry against Sales Invoice
    # ---------------------------------------------------
    pe = get_payment_entry(
        "Sales Invoice",
        si.name,
        bank_account=cash_account
    )
    pe.mode_of_payment = "Cash"
    pe.paid_to = cash_account
    pe.reference_no = si.name
    pe.reference_date = si.posting_date
    pe.custom_currency_exchange_id = self.name
    pe.remarks = f"Payment Entry for Currency Exchange {self.name} against Sales Invoice {si.name}"

    pe.flags.ignore_permissions = True
    pe.save(ignore_permissions=True)
    pe.flags.ignore_permissions = True
    pe.submit()

    # ---------------------------------------------------
    # 5. Update Currency Exchange Doc
    # ---------------------------------------------------
    self.db_set(
        {
            "sales_invoice_number": si.name,
            "purchase_invoice_number": None,
            "payment_entry": pe.name,
            "final_amount": si.grand_total,
            "issue_stock_entry": None,
            "receipt_stock_entry": receipt_entry
        },
        update_modified=False
    )

    return si.name


@frappe.whitelist()
def create_purchase_invoice_from_exchange(self):
    buying_price_name = "Buying " + self.warehouse

    if not self.denomination:
        frappe.throw("No denomination rows found")

    # ---------------------------------------------------
    # 1. Resolve Supplier for Customer
    # ---------------------------------------------------
    supplier = frappe.db.get_value("Customer", self.customer_id, "custom_supplier")
    if not supplier or not frappe.db.exists("Supplier", supplier):
        if frappe.db.exists("Supplier", self.customer_id):
            supplier = self.customer_id
        else:
            from moneygram.moneygram.api.sync_supplier_fields import sync_supplier_on_customer_save
            cust_doc = frappe.get_doc("Customer", self.customer_id)
            sync_supplier_on_customer_save(cust_doc)
            supplier = frappe.db.get_value("Customer", self.customer_id, "custom_supplier") or self.customer_id

    company = (
        frappe.defaults.get_user_default("Company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or "MMEL"
    )

    # ---------------------------------------------------
    # 2. Build Invoice Items for Foreign Currency
    # ---------------------------------------------------
    items = []
    for row in self.denomination:
        if not row.denomination or not row.qty:
            continue

        rate = get_item_rate(row.denomination, buying_price_name)
        if not rate:
            if row.amount and float(row.qty):
                rate = float(row.amount) / float(row.qty)
            elif row.amount:
                rate = float(row.amount)
            else:
                rate = frappe.db.get_value("Item", row.denomination, "valuation_rate") or 0

        if not rate:
            frappe.throw(f"No buying price found for Item {row.denomination} in {buying_price_name}")

        items.append({
            "item_code": row.denomination,
            "qty": float(row.qty),
            "rate": rate,
            "warehouse": self.warehouse
        })

    # ---------------------------------------------------
    # 3. Create Purchase Invoice (update_stock = 1 receives foreign currency)
    # ---------------------------------------------------
    pi = frappe.new_doc("Purchase Invoice")
    pi.naming_series = "ACC-PINV-.YYYY.-"
    pi.supplier = supplier
    pi.company = company
    pi.update_stock = 1
    pi.set_warehouse = self.warehouse
    pi.buying_price_list = buying_price_name
    pi.due_date = pi.posting_date
    pi.mode_of_payment = "Cash"
    pi.custom_currency_exchange_id = self.name
    if getattr(self, "remarks", None):
        pi.remarks = self.remarks
    else:
        pi.remarks = f"Purchase Invoice for Currency Exchange {self.name}"

    pi.set("items", items)

    pi.flags.ignore_permissions = True
    pi.save(ignore_permissions=True)
    pi.flags.ignore_permissions = True
    pi.submit()

    # ---------------------------------------------------
    # 4. Resolve Cash Account
    # ---------------------------------------------------
    from moneygram.moneygram.api.app_configuration import get_cash_account_for_warehouse
    cash_account = get_cash_account_for_warehouse(self.warehouse)

    # ---------------------------------------------------
    # 5. Create Material Issue for local currency cash given to customer
    # ---------------------------------------------------
    issue_entry = create_stock_entry_for_buy_issue(
        self,
        purchase_invoice_name=pi.name,
        cash_account=cash_account
    )

    # ---------------------------------------------------
    # 6. Create Payment Entry paying Supplier against Purchase Invoice
    # ---------------------------------------------------
    pe = get_payment_entry(
        "Purchase Invoice",
        pi.name,
        bank_account=cash_account
    )
    pe.mode_of_payment = "Cash"
    pe.paid_from = cash_account
    pe.reference_no = pi.name
    pe.reference_date = pi.posting_date
    pe.custom_currency_exchange_id = self.name
    pe.remarks = f"Payment Entry for Currency Exchange {self.name} against Purchase Invoice {pi.name}"

    pe.flags.ignore_permissions = True
    pe.save(ignore_permissions=True)
    pe.flags.ignore_permissions = True
    pe.submit()

    # ---------------------------------------------------
    # 7. Update Currency Exchange Doc
    # ---------------------------------------------------
    self.db_set(
        {
            "purchase_invoice_number": pi.name,
            "sales_invoice_number": None,
            "payment_entry": pe.name,
            "final_amount": pi.grand_total,
            "issue_stock_entry": issue_entry,
            "receipt_stock_entry": None
        },
        update_modified=False
    )

    return pi.name


def create_stock_entry_for_buy_issue(
    self,
    purchase_invoice_name,
    cash_account=None
):
    if not cash_account:
        from moneygram.moneygram.api.app_configuration import get_cash_account_for_warehouse
        cash_account = get_cash_account_for_warehouse(self.warehouse)

    if not self.receiver__gets:
        frappe.throw(
            "No local Currency rows found for Stock Entry"
        )

    company = (
        frappe.defaults.get_user_default("Company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or "MMEL"
    )

    from moneygram.moneygram.api.stock_validation import assert_stock_available
    assert_stock_available(
        self.warehouse, self.receiver__gets, "Currency Cash Not Available"
    )

    issue_entry = frappe.new_doc("Stock Entry")
    issue_entry.stock_entry_type = "Material Issue"
    issue_entry.company = company

    issue_items = []
    for row in self.receiver__gets:
        if not row.denomination or not row.qty:
            continue

        issue_items.append({
            "item_code": row.denomination,
            "qty": float(row.qty),
            "s_warehouse": self.warehouse,
            "basic_rate": row.amount,
            "expense_account": cash_account
        })

    issue_entry.set("items", issue_items)
    issue_entry.remarks = (
        f"Material Issue for Currency Exchange {self.name} "
        f"(Purchase Invoice: {purchase_invoice_name})"
    )
    issue_entry.custom_currency_exchange_id = self.name

    issue_entry.flags.ignore_permissions = True
    issue_entry.save(ignore_permissions=True)
    issue_entry.flags.ignore_permissions = True
    issue_entry.submit()

    return issue_entry.name


# Backwards compatibility alias
def create_stock_entry_for_buy(self, invoice_name, cash_account=None):
    issue_name = create_stock_entry_for_buy_issue(self, invoice_name, cash_account=cash_account)
    return issue_name, None


def create_stock_entry_for_sell(
    self,
    sales_invoice_name,
    cash_account=None
):
    if not cash_account:
        from moneygram.moneygram.api.app_configuration import get_cash_account_for_warehouse
        cash_account = get_cash_account_for_warehouse(self.warehouse)

    if not self.receiver__gets:
        frappe.throw(
            "No denomination rows found for Stock Entry"
        )

    company = (
        frappe.defaults.get_user_default("Company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or "MMEL"
    )

    receipt_entry = frappe.new_doc("Stock Entry")
    receipt_entry.stock_entry_type = "Material Receipt"
    receipt_entry.company = company

    items = []
    for row in self.receiver__gets:
        if not row.denomination or not row.qty:
            continue

        items.append({
            "item_code": row.denomination,
            "qty": float(row.qty),
            "t_warehouse": self.warehouse,
            "basic_rate": row.amount,
            "expense_account": cash_account
        })

    receipt_entry.set("items", items)
    receipt_entry.remarks = (
        f"Material Receipt for Currency Exchange {self.name} "
        f"(Sales Invoice: {sales_invoice_name})"
    )
    receipt_entry.custom_currency_exchange_id = self.name

    receipt_entry.flags.ignore_permissions = True
    receipt_entry.save(ignore_permissions=True)
    receipt_entry.flags.ignore_permissions = True
    receipt_entry.submit()

    return receipt_entry.name


@frappe.whitelist()
def cancel_currency_exchange(docname):
    if not docname:
        frappe.throw("Document Name is required.")

    if not frappe.db.exists("Currency Exchange For Customer", docname):
        frappe.throw(f"Currency Exchange For Customer {docname} not found.")

    doc = frappe.get_doc("Currency Exchange For Customer", docname)

    # ---------------------------------------------------
    # 1. Cancel Payment Entry
    # ---------------------------------------------------
    if doc.payment_entry:
        if frappe.db.exists("Payment Entry", doc.payment_entry):
            pe = frappe.get_doc("Payment Entry", doc.payment_entry)
            if pe.docstatus == 1:
                pe.cancel()

    # ---------------------------------------------------
    # 2. Cancel Stock Entries
    # ---------------------------------------------------
    stock_entries = [
        getattr(doc, "issue_stock_entry", None),
        getattr(doc, "receipt_stock_entry", None),
        getattr(doc, "stock_entry", None)
    ]

    for stock_entry in stock_entries:
        if stock_entry and frappe.db.exists("Stock Entry", stock_entry):
            se = frappe.get_doc("Stock Entry", stock_entry)
            if se.docstatus == 1:
                se.cancel()

    # ---------------------------------------------------
    # 3. Cancel Purchase Invoice (if BUY)
    # ---------------------------------------------------
    if getattr(doc, "purchase_invoice_number", None):
        if frappe.db.exists("Purchase Invoice", doc.purchase_invoice_number):
            pi = frappe.get_doc("Purchase Invoice", doc.purchase_invoice_number)
            if pi.docstatus == 1:
                pi.cancel()

    # ---------------------------------------------------
    # 4. Cancel Sales Invoice (if SELL)
    # ---------------------------------------------------
    if getattr(doc, "sales_invoice_number", None):
        if frappe.db.exists("Sales Invoice", doc.sales_invoice_number):
            si = frappe.get_doc("Sales Invoice", doc.sales_invoice_number)
            if si.docstatus == 1:
                si.cancel()

    # ---------------------------------------------------
    # 5. Cancel Currency Exchange
    # ---------------------------------------------------
    if doc.docstatus == 1:
        doc.cancel()

    frappe.db.commit()

    return {
        "status": "success",
        "message": (
            "Currency Exchange and all linked documents "
            "cancelled successfully."
        )
    }



@frappe.whitelist()
def update_currency_exchange_customer(
    doc,
    method=None
):
    currency_exchange_name = (
        frappe.db.get_value(
            "Currency Exchange For Customer",
            {
                "sales_invoice_number": doc.name
            },
            "name"
        )
    )

    if not currency_exchange_name:
        return

    currency_doc = frappe.get_doc(
        "Currency Exchange For Customer",
        currency_exchange_name
    )

    currency_doc.db_set(
        "final_amount",
        doc.grand_total,
        update_modified=False
    )

    frappe.db.commit()


def send_thermal_receipt_email_job(docname):
    try:
        doc = frappe.get_doc("Currency Exchange For Customer", docname)
        send_thermal_receipt_email(doc)
    except Exception:
        frappe.log_error(
            frappe.get_traceback(),
            f"Thermal Receipt Email Job Error for {docname}"
        )


def send_thermal_receipt_email(self):
    """Email a PDF using the same invoice layout as the exchange success page."""
    is_buy = str(self.exchange_type or "").upper() == "BUY"
    invoice_doctype = "Purchase Invoice" if is_buy else "Sales Invoice"
    invoice_name = self.purchase_invoice_number if is_buy else self.sales_invoice_number

    if not invoice_name or not self.receiver_mailid:
        return

    invoice = frappe.get_doc(invoice_doctype, invoice_name)

    def esc(value):
        return escape_html(str(value)) if value is not None else ""

    def amount(value, decimals=2):
        return f"{flt(value or 0, decimals):,.{decimals}f}"

    company_doc = frappe.get_doc("Company", invoice.company)
    company = company_doc.company_name or company_doc.name
    company_phone = company_doc.phone_no or ""

    address_name = invoice.company_address
    if not address_name:
        from erpnext.setup.doctype.company.company import get_default_company_address

        address_name = get_default_company_address(company_doc.name)

    company_address = ""
    if address_name and frappe.db.exists("Address", address_name):
        address_doc = frappe.get_doc("Address", address_name)
        company_address = ", ".join(
            str(value).strip()
            for value in (
                address_doc.address_line1,
                address_doc.address_line2,
                address_doc.city,
                address_doc.state,
                address_doc.pincode,
                address_doc.country,
            )
            if value
        )

    customer_doc = None
    if self.customer_id and frappe.db.exists("Customer", self.customer_id):
        customer_doc = frappe.get_doc("Customer", self.customer_id)

    customer_name = (
        self.customer_full_name
        or getattr(customer_doc, "custom_full_name", None)
        or invoice.customer_name
        or invoice.supplier_name
        or invoice.customer
        or invoice.supplier
        or "—"
    )
    customer_id = invoice.customer or invoice.supplier or self.customer_id or ""
    customer_email = (
        self.receiver_mailid
        or getattr(customer_doc, "email_id", None)
        or getattr(invoice, "contact_email", None)
        or "—"
    )
    customer_mobile = (
        self.phone_number
        or getattr(customer_doc, "mobile_no", None)
        or getattr(invoice, "contact_mobile", None)
        or getattr(invoice, "mobile_no", None)
        or "—"
    )
    dob = getattr(customer_doc, "custom_date_of_birth", None) or ""
    currency = invoice.currency or "FJD"
    remarks = invoice.remarks or self.remarks or ""
    txn_id = invoice.name or "—"
    is_cancelled = invoice.docstatus == 2 or str(invoice.status or "").lower() == "cancelled"

    raw_date = invoice.posting_date or invoice.creation or invoice.modified
    posting_date = frappe.utils.getdate(raw_date).strftime("%d/%m/%Y") if raw_date else "—"
    raw_time = invoice.posting_time or ""
    if not raw_time and invoice.creation:
        raw_time = getattr(invoice.creation, "time", lambda: "")()
    time_parts = str(raw_time).split(".")[0].rstrip("Z").split(":")
    posting_time = ""
    if len(time_parts) >= 2:
        try:
            hour = int(time_parts[0])
            minute = time_parts[1].zfill(2)
            seconds = f":{time_parts[2].zfill(2)}" if len(time_parts) > 2 else ""
            suffix = "PM" if hour >= 12 else "AM"
            hour = hour % 12 or 12
            posting_time = f"{hour:02d}:{minute}{seconds} {suffix}"
        except ValueError:
            posting_time = str(raw_time)
    generated_at = f"{posting_date}{' ' + posting_time if posting_time else ''}"

    ex_rate = flt(getattr(self, "exchange_rate", 0) or invoice.conversion_rate or 0)
    if not ex_rate and flt(self.receiver_gets):
        ex_rate = flt(self.total_foreign_currency) / flt(self.receiver_gets)
    sender_currency = self.my_currency or ""
    receiver_currency = self.send_or_receive_currency or currency
    exchange_rate_text = ""
    if ex_rate > 0:
        exchange_rate_text = (
            f"1 {receiver_currency} = {amount(ex_rate, 4)} {sender_currency}"
            if sender_currency and receiver_currency and sender_currency != receiver_currency
            else amount(ex_rate, 4)
        )

    rows = list(invoice.items or [])
    single_item_mode = bool(rows) and all(
        re.fullmatch(r"[A-Z]{3}", str(item.item_code or "").strip()) for item in rows
    )
    net_total = flt(invoice.net_total or invoice.total or 0)
    total_taxes = flt(invoice.total_taxes_and_charges or 0)
    discount_amount = flt(
        getattr(invoice, "total_discount_amount", None)
        or getattr(invoice, "discount_amount", 0)
    )
    grand_total = flt(invoice.grand_total or 0)
    rounded_total = flt(invoice.rounded_total or grand_total)
    in_words = getattr(invoice, "in_words", None) or ""
    is_buy_tx = is_buy or invoice_doctype == "Purchase Invoice"

    table_rows = []
    for item in rows:
        code = item.item_code or "—"
        qty = flt(item.qty or 0)
        item_amount = flt(item.amount or 0)
        if single_item_mode:
            direction = f"{code} → {currency}" if is_buy_tx else f"{currency} → {code}"
            exchanged = f"{code} {amount(qty)}" if is_buy_tx else f"{currency} {amount(rounded_total)}"
            received = f"{currency} {amount(rounded_total)}" if is_buy_tx else f"{code} {amount(qty)}"
            cells = (direction, exchanged, received)
        else:
            cells = (
                code,
                str(item.qty or 0),
                amount(item_amount),
            )
        table_rows.append(
            "<tr>"
            + "".join(f"<td>{esc(value)}</td>" for value in cells)
            + "</tr>"
        )
    if not table_rows:
        table_rows.append('<tr><td colspan="3" class="empty">No items available</td></tr>')

    tax_row = (
        f'<tr><td>Taxes:</td><td>{esc(currency)} {amount(total_taxes)}</td></tr>'
        if total_taxes > 0
        else ""
    )
    discount_row = (
        f'<tr><td>Discount:</td><td>-{esc(currency)} {amount(discount_amount)}</td></tr>'
        if discount_amount > 0
        else ""
    )
    net_row = (
        f'<tr><td>Net Total:</td><td>{esc(currency)} {amount(net_total)}</td></tr>'
        if not single_item_mode
        else ""
    )
    rounded_row = (
        f'<tr class="rounded"><td>Rounded Total:</td><td>{esc(currency)} {amount(rounded_total)}</td></tr>'
        if not single_item_mode
        else ""
    )
    item_heading = "Currency Exchange" if single_item_mode else "Currency Code with Denomination"
    qty_heading = "Exchanged Amount" if single_item_mode else "Qty"
    amount_heading = "Amount Received" if single_item_mode else f"Amount ({currency})"
    company_logo_path = os.path.join(
        os.path.dirname(frappe.get_app_path("home")),
        "frontend",
        "src",
        "assets",
        "MH.png",
    )
    with open(company_logo_path, "rb") as logo_file:
        company_logo = base64.b64encode(logo_file.read()).decode("ascii")

    html = f"""
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          @page {{ size: A4; margin: 8mm; }}
          * {{ box-sizing: border-box; }}
          body {{ margin: 0; color: #0f172a; background: #fff; font: 11px Arial, sans-serif; }}
          .page {{ width: 100%; max-width: 800px; margin: 0 auto; padding: 18px; }}
          table {{ border-collapse: collapse; }}
          .header {{ width: 100%; border-bottom: 2px solid {'#fecaca' if is_cancelled else '#dbeafe'}; margin-bottom: 16px; }}
          .header td {{ vertical-align: top; padding-bottom: 14px; }}
          .brand {{ width: 55%; }}
          .brand img {{ width: 40px; height: auto; vertical-align: middle; margin-right: 10px; }}
          .brand-name {{ display: inline-block; vertical-align: middle; font-size: 18px; font-weight: 900; text-transform: uppercase; }}
          .company-details {{ margin-top: 8px; color: #475569; font-size: 10px; line-height: 1.5; }}
          .meta {{ text-align: right; }}
          .title {{ margin: 0 0 8px; color: {'#dc2626' if is_cancelled else '#2563eb'}; font-size: 23px; font-weight: 900; letter-spacing: 2px; text-transform: uppercase; }}
          .meta-row {{ margin-top: 4px; }}
          .label {{ color: #64748b; font-weight: 700; }}
          .columns {{ width: 100%; margin-bottom: 16px; }}
          .columns > tbody > tr > td {{ width: 50%; vertical-align: top; }}
          .card {{ padding: 13px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; }}
          .card-title {{ margin: 0 0 10px; color: #2563eb; font-size: 10px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }}
          .info-row {{ padding: 3px 0; }}
          .info-label {{ display: inline-block; width: 85px; color: #64748b; }}
          .info-value {{ font-weight: 600; overflow-wrap: anywhere; }}
          .currency-card {{ margin-bottom: 8px; text-align: center; background: {'#fef2f2' if is_cancelled else '#eff6ff'}; }}
          .remarks {{ color: #475569; font-style: italic; line-height: 1.5; }}
          .items {{ width: 100%; margin-bottom: 14px; }}
          .items th {{ padding: 8px; color: #fff; background: {'#b91c1c' if is_cancelled else '#0f172a'}; font-size: 9px; text-align: left; text-transform: uppercase; }}
          .items th:nth-child(2) {{ text-align: {'right' if single_item_mode else 'center'}; }}
          .items th:last-child, .items td:last-child {{ text-align: right; }}
          .items td {{ padding: 8px; border-bottom: 1px solid #e2e8f0; }}
          .items td:nth-child(2) {{ text-align: {'right' if single_item_mode else 'center'}; font-family: monospace; }}
          .items td:last-child {{ font-weight: 700; font-family: monospace; }}
          .empty {{ text-align: center !important; color: #94a3b8; }}
          .totals {{ width: 100%; margin: 14px 0; }}
          .totals td {{ padding: 5px 8px; }}
          .totals .summary {{ width: 50%; }}
          .totals .summary table {{ width: 100%; background: #f8fafc; }}
          .totals .summary td:last-child {{ text-align: right; font-family: monospace; font-weight: 600; }}
          .totals .grand td {{ border-top: 1px solid #cbd5e1; font-size: 13px; font-weight: 900; }}
          .totals .rounded td:last-child {{ color: {'#dc2626' if is_cancelled else '#2563eb'}; }}
          .footer {{ margin-top: 14px; padding-top: 10px; border-top: 1px solid #e2e8f0; }}
          .words-label {{ color: #94a3b8; font-size: 9px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }}
          .words {{ margin-top: 4px; font-weight: 600; }}
          .generated {{ margin-top: 10px; color: #64748b; }}
          .watermark {{ margin-top: 16px; color: #cbd5e1; font-size: 9px; letter-spacing: 2px; text-align: center; text-transform: uppercase; }}
          @media print {{ body {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }} }}
        </style>
      </head>
      <body>
        <div class="page">
          <table class="header">
            <tr>
              <td class="brand">
                <img src="data:image/png;base64,{company_logo}" alt="MH Logo">
                <span class="brand-name">{esc(company)}</span>
                <div class="company-details">
                  {f'<div>{esc(company_address)}</div>' if company_address else ''}
                  {f'<div>Phone: {esc(company_phone)}</div>' if company_phone else ''}
                </div>
              </td>
              <td class="meta">
                <h1 class="title">Invoice</h1>
                <div class="meta-row"><span class="label">Invoice ID:</span> <strong>{esc(txn_id)}</strong></div>
                <div class="meta-row"><span class="label">Date:</span> {esc(posting_date)}</div>
                {f'<div class="meta-row"><span class="label">Time:</span> {esc(posting_time)}</div>' if posting_time else ''}
                {f'<div class="meta-row"><span class="label">Exchange Rate:</span> <strong>{esc(exchange_rate_text)}</strong></div>' if exchange_rate_text else ''}
              </td>
            </tr>
          </table>

          <table class="columns">
            <tr>
              <td style="padding-right:8px;">
                <div class="card">
                  <h2 class="card-title">{'Supplier / Customer Information' if invoice_doctype == 'Purchase Invoice' else 'Customer Information'}</h2>
                  <div class="info-row"><span class="info-label">Name:</span><span class="info-value">{esc(customer_name)}</span></div>
                  {f'<div class="info-row"><span class="info-label">{ "ID / Supplier" if invoice_doctype == "Purchase Invoice" else "Customer ID" }:</span><span class="info-value">{esc(customer_id)}</span></div>' if customer_id else ''}
                  {f'<div class="info-row"><span class="info-label">Date of Birth:</span><span class="info-value">{esc(frappe.utils.getdate(dob).strftime("%d/%m/%Y"))}</span></div>' if dob else ''}
                  <div class="info-row"><span class="info-label">Email:</span><span class="info-value">{esc(customer_email or "—")}</span></div>
                  <div class="info-row"><span class="info-label">Mobile:</span><span class="info-value">{esc(customer_mobile)}</span></div>
                </div>
              </td>
              <td style="padding-left:8px;">
                <div class="card currency-card">
                  <div class="label">Currency</div>
                  <strong>{esc(currency)}</strong>
                </div>
                {f'<div class="card remarks"><div class="card-title">Remarks</div>{esc(remarks if remarks and remarks != "No Remarks" else "No Remarks")}</div>' if not single_item_mode else ''}
              </td>
            </tr>
          </table>

          <table class="items">
            <thead>
              <tr><th>{esc(item_heading)}</th><th>{esc(qty_heading)}</th><th>{esc(amount_heading)}</th></tr>
            </thead>
            <tbody>{''.join(table_rows)}</tbody>
          </table>

          <table class="totals">
            <tr>
              <td></td>
              <td class="summary">
                <table>
                  {f'<tr><td>Net Total:</td><td>{esc(currency)} {amount(net_total)}</td></tr>' if net_row else ''}
                  {tax_row}
                  {discount_row}
                  <tr class="grand"><td>Grand Total:</td><td>{esc(currency)} {amount(rounded_total if single_item_mode else grand_total)}</td></tr>
                  {rounded_row}
                </table>
              </td>
            </tr>
          </table>

          <div class="footer">
            <div class="words-label">Total Amount in Words</div>
            <div class="words">{esc(in_words or "—")}</div>
            <div class="generated"><span class="words-label">Generated Date &amp; Time</span><br>{esc(generated_at)}</div>
          </div>
          <div class="watermark">This is a computer generated document.</div>
        </div>
      </body>
    </html>
    """

    pdf_content = get_pdf(html)
    file_name = f"Invoice-{invoice_name}.pdf".replace(" ", "_")

    file_doc = frappe.new_doc("File")
    file_doc.file_name = file_name
    file_doc.content = pdf_content
    file_doc.attached_to_doctype = self.doctype
    file_doc.attached_to_name = self.name
    file_doc.is_private = 1
    file_doc.insert(ignore_permissions=True)

    frappe.sendmail(
        recipients=self.receiver_mailid,
        subject=f"Your Receipt from {company} - Ref: {invoice_name}",
        content=(
            f"Dear {esc(customer_name)},<br><br>"
            f"Please find your attached receipt for invoice {esc(invoice_name)}.<br><br>"
            f"Regards,<br>{esc(company)}"
        ),
        attachments=[{"fname": file_name, "fcontent": pdf_content}],
        now=False,
    )
