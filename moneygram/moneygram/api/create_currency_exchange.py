import frappe
import json
from frappe.utils import flt

@frappe.whitelist()
def create_currency_exchange(data=None):
    try:
        #add a function to check stock avalablity before creating sales invoice and stock entry
        if isinstance(data, str):
            data = json.loads(data)

        if not data:
            return {"status": "error", "message": "No data provided"}

        from moneygram.currency_stock import prepare_exchange
        prepare_exchange(data)

        # Check the selected counter before creating or updating a customer.
        from moneygram.custom_pos.service import assert_pos_transaction_allowed
        custom_pos_session = assert_pos_transaction_allowed(data.get("warehouse"))

        documents = data.get("documents") or []
        if not isinstance(documents, list):
            frappe.throw("Documents must be a list of document rows.")
        for index, row in enumerate(documents, 1):
            if not isinstance(row, dict):
                frappe.throw(f"Document row {index} is invalid.")
            for field in ("document_type", "attachment"):
                if not isinstance(row.get(field), str) or not row[field].strip():
                    frappe.throw(f"Document row {index}: provide a document type and upload the attachment again.")
            if row.get("notes") is not None and not isinstance(row.get("notes"), str):
                frappe.throw(f"Document row {index}: notes must be text.")
            row["attachment"] = "/" + row["attachment"].lstrip("/") if row["attachment"].startswith(("//files/", "//private/files/")) else row["attachment"]

        from moneygram.moneygram.api.get_transactions import generate_unique_customer_id

        customer_id = data.get("customer_id")
        if not customer_id and data.get("customer_name_and_dob"):
            customer_id = data.get("customer_name_and_dob")

        if not customer_id or not str(customer_id).strip():
            customer_id = generate_unique_customer_id()
        else:
            customer_id = str(customer_id).strip().upper()

        existing_customer = frappe.db.exists("Customer", customer_id)
        if not existing_customer:
            existing_by_cust_id = frappe.db.get_value("Customer", {"custom_customer_id": customer_id}, "name")
            if existing_by_cust_id:
                existing_customer = existing_by_cust_id
        if not existing_customer and data.get("full_name"):
            existing_by_name = frappe.db.get_value("Customer", {"custom_full_name": data.get("full_name")}, "name")
            if existing_by_name:
                existing_customer = existing_by_name

        if not existing_customer:
            customer = frappe.new_doc("Customer")
            customer.name = customer_id
            customer.customer_name = customer_id
            customer.custom_customer_id = customer_id
            customer.customer_type = "Individual"
            customer.customer_group = "Individual"
            customer.custom_first_name = data.get("first_name")
            customer.custom_middle_name = data.get("middle_name")
            customer.custom_last_name = data.get("last_name")
            customer.custom_full_name = data.get("full_name")
            customer.custom_date_of_birth = data.get("date_of_birth")
            customer.custom_country = data.get("destination_country")
            customer.custom_city = data.get("city__province")
            customer.email_id = data.get("receiver_mailid")
            customer.custom_government_id = data.get("government_id")
            customer.custom_id_issue_country = data.get("id_issue_country")
            customer.custom_id_issue_stateprovince = data.get("id_issue_stateprovince")
            customer.custom_second_last_name_family_name = data.get("second_last_name_family_name")
            customer.custom_occupation = data.get("occupation")

            id_number = data.get("id_number")
            id_type = data.get("government_id")

            id_field_map = {
                "Passport": "custom_passport_number",
                "Voter ID Card": "custom_voter_id_number",
                "Driver's Licence": "custom_drivers_licence_number",
                "TIN Card": "custom_tin_number",
            }

            id_field = id_field_map.get(id_type)
            if id_field and id_number:
                setattr(customer, id_field, id_number)

            image_url = data.get("customer_image") or data.get("image") or data.get("customer_photo")
            if image_url:
                customer.image = image_url
            gov_doc_url = data.get("passport_photo__scan") or data.get("government_id_photo__scan")
            if gov_doc_url:
                customer.custom_government_document = gov_doc_url

            if data.get("tin_number"):
                customer.custom_tin_number = data.get("tin_number")

            phone_val = data.get("phone_number") or data.get("mobile_no") or data.get("phone")
            if phone_val:
                customer.mobile_no = str(phone_val).strip()

            risk_val = data.get("risk_level") or data.get("custom_risk_level")
            if risk_val:
                customer.custom_risk_level = risk_val

            customer.insert(ignore_permissions=True)
            active_customer_id = customer.name

            # Also create Supplier with the exact same ID and parameters
            if not frappe.db.exists("Supplier", active_customer_id):
                supplier = frappe.new_doc("Supplier")
                supplier.name = active_customer_id
                supplier.supplier_name = active_customer_id
                supplier.supplier_group = "Local"
                supplier.supplier_type = "Individual"
                supplier.custom_customer_id = active_customer_id
                supplier.custom_customer = active_customer_id
                supplier.custom_first_name = data.get("first_name")
                supplier.custom_middle_name = data.get("middle_name")
                supplier.custom_last_name = data.get("last_name")
                supplier.custom_full_name = data.get("full_name")
                supplier.custom_date_of_birth = data.get("date_of_birth")
                supplier.custom_country = data.get("destination_country")
                supplier.custom_city = data.get("city__province")
                supplier.email_id = data.get("receiver_mailid")
                supplier.custom_government_id = data.get("government_id")
                supplier.custom_id_issue_country = data.get("id_issue_country")
                supplier.custom_id_issue_stateprovince = data.get("id_issue_stateprovince")
                supplier.custom_second_last_name_family_name = data.get("second_last_name_family_name")
                supplier.custom_occupation = data.get("occupation")

                if id_field and id_number:
                    setattr(supplier, id_field, id_number)

                if image_url:
                    supplier.image = image_url
                if gov_doc_url:
                    supplier.custom_government_document = gov_doc_url
                if data.get("tin_number"):
                    supplier.custom_tin_number = data.get("tin_number")
                if phone_val:
                    supplier.mobile_no = str(phone_val).strip()
                if risk_val:
                    supplier.custom_risk_level = risk_val

                supplier.insert(ignore_permissions=True)

            frappe.db.set_value("Customer", active_customer_id, "custom_supplier", active_customer_id, update_modified=False)
        else:
            active_customer_id = existing_customer
            if not frappe.db.exists("Supplier", active_customer_id):
                from moneygram.moneygram.api.sync_supplier_fields import create_suppliers_for_existing_customers
                create_suppliers_for_existing_customers()
            else:
                if not frappe.db.get_value("Supplier", active_customer_id, "custom_customer"):
                    frappe.db.set_value("Supplier", active_customer_id, "custom_customer", active_customer_id, update_modified=False)
                if not frappe.db.get_value("Customer", active_customer_id, "custom_supplier"):
                    frappe.db.set_value("Customer", active_customer_id, "custom_supplier", active_customer_id, update_modified=False)

            customer_image_url = data.get("customer_image") or data.get("image") or data.get("customer_photo")
            if customer_image_url:
                frappe.db.set_value("Customer", active_customer_id, "image", customer_image_url)
                if frappe.db.exists("Supplier", active_customer_id):
                    frappe.db.set_value("Supplier", active_customer_id, "image", customer_image_url)
            risk_val = data.get("risk_level") or data.get("custom_risk_level")
            if risk_val:
                frappe.db.set_value("Customer", active_customer_id, "custom_risk_level", risk_val)
                if frappe.db.exists("Supplier", active_customer_id):
                    frappe.db.set_value("Supplier", active_customer_id, "custom_risk_level", risk_val)
                try:
                    cust_doc = frappe.get_doc("Customer", active_customer_id)
                    if hasattr(cust_doc, "custom_risk_level"):
                        cust_doc.custom_risk_level = risk_val
                    cust_doc.flags.ignore_permissions = True
                    cust_doc.save(ignore_permissions=True)
                    frappe.db.commit()
                except Exception:
                    frappe.db.commit()

        request_reference = data.get("customer_request_reference")
        customer_request = None
        if request_reference:
            if not frappe.db.exists("Customer Forex Request", request_reference):
                frappe.throw("Customer Forex Request was not found.")
            customer_request = frappe.get_doc("Customer Forex Request", request_reference)
            if customer_request.status != "Approved" or customer_request.currency_exchange:
                frappe.throw("The customer Forex request is not approved or already has a mapped transaction.")
            if customer_request.warehouse != data.get("warehouse"):
                frappe.throw("The Currency Exchange branch must match the customer request branch.")

        # Final RBF enforcement is server-side; the preview endpoint is never
        # trusted as an authorization to complete an exchange.
        # Sanctions screening is independent from RBF limits and always runs.
        # It deliberately reads the saved Customer identity on the server.
        from moneygram.sanctions.service import assert_transaction_clear
        sanctions_result = assert_transaction_clear(
            active_customer_id,
            acknowledged_references=data.get("sanctions_acknowledged_references"),
        )

        from moneygram.rbf.service import assert_compliant
        rbf_payload = dict(data)
        rbf_payload["transaction_type"] = "MONEY_EXCHANGE"
        rbf_payload["transaction_direction"] = str(data.get("exchangeType") or "").upper()
        rbf_payload["local_currency"] = "FJD"
        rbf_payload["customer_id"] = active_customer_id
        rbf_result = assert_compliant(rbf_payload)

        doc = frappe.get_doc({
            "doctype": "Currency Exchange For Customer",
            "documents": data.get("documents") or [],
            "verification_id_type": data.get("verification_id_type") or "GOVERNMENT_ID",
            "government_id_photo__scan": data.get("government_id_photo__scan"),
            "passport_number": data.get("passport_number"),
            "id_number": data.get("id_number"),
            "phone_number": data.get("phone_number") or data.get("mobile_no") or data.get("phone") or (frappe.db.get_value("Customer", active_customer_id, "mobile_no") if active_customer_id else None),
            "passport_photo__scan": data.get("passport_photo__scan"),
            "government_id": data.get("government_id"),
            "customer_id": active_customer_id,
            "ticket": data.get("ticket"),
            "customer_full_name": data.get("full_name") or (frappe.db.get_value("Customer", active_customer_id, "custom_full_name") if active_customer_id else None),

            "rbfnumber": data.get("rbf_number") or data.get("rbfnumber") or data.get("rbf_id"),
            "rbf_id": data.get("rbf_number") or data.get("rbfnumber") or data.get("rbf_id"),
            "rbf_document": data.get("rbf_document"),
            "tin_number": data.get("tin_number") or (frappe.db.get_value("Customer", active_customer_id, "custom_tin_number") if active_customer_id else None),
            "annual_compliance": data.get("annual_compliance") or data.get("tax_clearance_document"),
            "rbf_purpose": data.get("rbf_purpose"),
            "rbf_source_of_funds": data.get("source_of_funds"),
            "rbf_nationality_type": data.get("nationality_type"),
            "rbf_nationality": data.get("nationality"),
            "rbf_other_nationality": data.get("other_nationality"),
            "rbf_residency_status": data.get("residency_status"),
            "rbf_approval": data.get("rbf_approval"),
            "rbf_documents_json": json.dumps(data.get("rbf_documents") or []),
            "rbf_fjd_equivalent": rbf_result.get("fjd_equivalent") or rbf_result.get("transaction_amount"),
            "rbf_beneficiary_reference": data.get("rbf_beneficiary_reference"),
            "rbf_student_reference": data.get("rbf_student_reference"),
            "rbf_family_reference": data.get("rbf_family_reference"),
            "rbf_invoice_reference": data.get("rbf_invoice_reference"),
            "passport_endorsement_completed": data.get("passport_endorsement_completed") or 0,
            "tf_form_reference": data.get("tf_form_reference"),
            "imported_funds_available_fjd": data.get("imported_funds_available_fjd"),
            "sanctions_screening_status": sanctions_result.get("status"),
            "sanctions_acknowledged_references": json.dumps(sanctions_result.get("acknowledged_references") or []),
            "sanctions_acknowledged_by": sanctions_result.get("acknowledged_by"),
            "risk_level": data.get("risk_level") or "Low",
            "remarks": data.get("remarks") or "",
            "id_issue_date": data.get("id_issue_date"),
            "id_expiry_date": data.get("id_expiry_date"),
            "purposeoftransaction": data.get("purposeOfTransaction"),
            "pnrnumber": data.get("pnrNumber"),
            "flight_number": data.get("flightNumber"),
            "airways_name": data.get("airwaysName"),
            "travel_destination": data.get("destination"),
            "travel_date": data.get("travelDate"),
            
            "receiver_mailid": data.get("receiver_mailid"),
            "first_name": data.get("first_name"),
            "last_name": data.get("last_name"),
            "destination_country": data.get("destination_country"),
            "c_or_p": data.get("city__province"),
            "warehouse": data.get("warehouse"),
            "custom_pos_session": custom_pos_session,

            "exchange_type": data.get("exchangeType"),
            "total_foreign_currency": data.get("send_amount"),
            "my_currency": data.get("you_send_currency_type"),
            "receiver_gets": data.get("they_receive"),
            "service_fee": data.get("transfer_fee"),
            "total_to_pay": data.get("total_amount"),
            "send_or_receive_currency": data.get("they_receive_currency_type"),
            "gst_amount": data.get("gst_amount"),
            "final_amount": data.get("total_amount"),

            
            "total_counted_sender": data.get("counted"),
            "oet_code": data.get("oet_code"),
        })

        #  Sender Denomination Table
        if data.get("denomination"):
            for row in data.get("denomination"):
                item_value = frappe.db.get_value("Item", {"item_code": row.get("denomination")}, "custom_attribute_value")
                doc.append("denomination", {
                    "denomination": row.get("denomination"),
                    "qty": row.get("qty"),
                    "amount": (float(item_value) * float(row.get("qty"))) / float(data.get("exchange_rate"))
                })

        if data.get("receiver__gets"):
            for row in data.get("receiver__gets"):
                item_value = frappe.db.get_value("Item", {"item_code": row.get("denomination")}, "custom_attribute_value")
                doc.append("receiver__gets", {
                    "denomination": row.get("denomination"),
                    "qty": row.get("qty"),
                    "amount": (float(item_value) * float(row.get("qty"))) / float(data.get("exchange_rate"))
                })

        doc.flags.ignore_permissions = True
        doc.insert(ignore_permissions=True)
        doc.flags.ignore_permissions = True
        doc.submit()

        if customer_request:
            customer_request.status = "Completed"
            customer_request.operator = frappe.session.user
            customer_request.currency_exchange = doc.name
            customer_request.completed_on = frappe.utils.now_datetime()
            customer_request.save(ignore_permissions=True)

        if rbf_result.get("applicable"):
            from moneygram.rbf.service import record_assessment, record_transaction_documents, reserve_allowance
            record_assessment(rbf_payload, rbf_result, "Currency Exchange For Customer", doc.name)
            record_transaction_documents(rbf_payload, rbf_result, "Currency Exchange For Customer", doc.name)
            reserve_allowance(rbf_payload, rbf_result, "Currency Exchange For Customer", doc.name)
        
        frappe.db.commit()
        doc.reload()
        inv_name = doc.sales_invoice_number or getattr(doc, "purchase_invoice_number", None)
        return {
            "status": "success",
            "message": "Currency Exchange Created Successfully",
            "data": {
                "name": doc.name,
                "invoice": inv_name,
                "sales_invoice_number": doc.sales_invoice_number,
                "purchase_invoice_number": getattr(doc, "purchase_invoice_number", None)
            }
        }

    except Exception as e:
        frappe.db.rollback()
        frappe.log_error(frappe.get_traceback(), "Currency Exchange API Error")
        frappe.clear_messages()
        return {"status": "error", "message": str(e)}
