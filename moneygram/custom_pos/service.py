"""Cash counter opening, closing and transaction gates.

All monetary comparisons use denomination face value in the native currency.
Counts record physical evidence; they never silently adjust ERPNext stock.
"""

import json
import re
from datetime import timedelta
from decimal import Decimal

import frappe
from frappe.utils import cint, get_datetime, getdate, now_datetime, nowdate

from moneygram.moneygram.api.allow_login import get_user_assigned_warehouses
from moneygram.moneygram.api.vault_transfer import get_warehouse_denominations_stock


OPEN_STATUSES = (
	"Opening Pending Approval",
	"Opening Hard Stop",
	"Open",
	"Closing",
	"Closing Pending Approval",
	"Closing Hard Stop",
)


def _decimal(value):
	return Decimal(str(value or 0))


def _amount(value):
	return float(value.quantize(Decimal("0.01")))


def _bool(value):
	return str(value).lower() in ("1", "true", "yes", "on")


def _configured(value, fallback):
	return fallback if value is None or value == "" else value


def is_enabled():
	# A missing value means the feature has not been enabled. Database failures
	# must propagate rather than silently opening the transaction gate.
	return _bool(frappe.db.get_single_value("App Configuration", "enable_custom_pos"))


def get_settings():
	config = frappe.get_single("App Configuration")
	max_days = int(_configured(config.get("custom_pos_max_open_days"), 7))
	if max_days < 1:
		frappe.throw("Maximum counter open days must be at least one.")
	defaults = {
		"notify": _decimal(_configured(config.get("custom_pos_default_notify_threshold"), 5)),
		"approval": _decimal(_configured(config.get("custom_pos_default_approval_threshold"), 10)),
	}
	_validate_thresholds(defaults)
	overrides = {}
	for row in config.get("custom_pos_currency_thresholds") or []:
		values = {
			"notify": _decimal(row.notify_threshold),
			"approval": _decimal(row.approval_threshold),
		}
		_validate_thresholds(values)
		location = (row.get("location") or "").strip()
		key = (location, row.currency)
		if key in overrides:
			scope = location or "All Locations"
			frappe.throw(f"Duplicate cash counter threshold for {scope} / {row.currency}")
		overrides[key] = values
	return {"enabled": is_enabled(), "max_open_days": max_days, "defaults": defaults, "overrides": overrides}


def _validate_thresholds(values):
	if not (0 <= values["notify"] < values["approval"]):
		frappe.throw("Cash counter thresholds must satisfy 0 ≤ notification < manager approval.")


def _thresholds(settings, currency, warehouse=None):
	values = (
		settings["overrides"].get((warehouse or "", currency))
		or settings["overrides"].get(("", currency))
		or settings["defaults"]
	)
	return {key + "_threshold": _amount(value) for key, value in values.items()}


def _variance_band(abs_variance, notify, approval, negative_stock=False, mix_mismatch=False, variance=0):
	if negative_stock or abs_variance > approval or (mix_mismatch and variance == 0):
		return "approval"
	if abs_variance >= notify and (abs_variance > 0 or mix_mismatch):
		return "warning"
	return "normal"


def _current_user():
	user = frappe.session.user
	if not user or user == "Guest":
		frappe.throw("Please log in before using the cash counter.", frappe.PermissionError)
	return user


def _is_manager(user=None):
	user = user or _current_user()
	return "POS Manager" in frappe.get_roles(user)


def _require_manager():
	if not _is_manager():
		frappe.throw("An assigned manager role is required.", frappe.PermissionError)


def _require_assigned_location(warehouse, user=None):
	user = user or _current_user()
	if not warehouse:
		frappe.throw("Select an active location before using the cash counter.")
	assigned = get_user_assigned_warehouses(frappe.get_doc("User", user))
	if not any(row["warehouse"] == warehouse and row.get("warehouse_type") != "Vault" for row in assigned):
		frappe.throw(f"You are not assigned to cash counter location {warehouse}.", frappe.PermissionError)
	return warehouse


def _lock_location(warehouse):
	rows = frappe.db.sql(
		"SELECT name, is_group, disabled, custom_is_vault FROM `tabWarehouse` WHERE name = %s FOR UPDATE",
		(warehouse,),
		as_dict=True,
	)
	if not rows or rows[0].is_group or rows[0].disabled or rows[0].custom_is_vault:
		frappe.throw("The active location must be an enabled cash counter warehouse.")


def _active_session(warehouse):
	rows = frappe.get_all(
		"Custom POS Session",
		filters={"warehouse": warehouse, "status": ["in", OPEN_STATUSES]},
		fields=["name", "warehouse", "status", "business_date", "opened_at", "opened_by", "opening_entry", "closing_entry", "closing_started_by"],
		order_by="creation desc",
		limit_page_length=2,
	)
	if len(rows) > 1:
		frappe.throw(f"Multiple active cash counter sessions exist for {warehouse}; manager investigation is required.")
	# Callers can change a session's status during opening, closing and review.
	# `frappe.get_all` returns a dict-like row whose missing `save` attribute
	# resolves to None, so always rehydrate the row as a document here.
	return frappe.get_doc("Custom POS Session", rows[0].name) if rows else None


def _is_overdue(session, settings):
	if not session or not session.opened_at:
		return False
	return now_datetime() > get_datetime(session.opened_at) + timedelta(days=settings["max_open_days"])


def assert_location_pos_open(warehouse):
	"""Guard a location changed by a server transaction; assignment checked elsewhere."""
	if not is_enabled():
		return None
	_lock_location(warehouse)
	session = _active_session(warehouse)
	if not session:
		frappe.throw(f"Complete an opening count for {warehouse} before starting a transaction.")
	if session.status != "Open":
		frappe.throw(f"Cash counter at {warehouse} is {session.status}. Complete its opening or closing first.")
	if _is_overdue(session, get_settings()):
		frappe.throw(f"Cash counter at {warehouse} is overdue. Close it before starting another transaction.")
	return session.name


def assert_pos_transaction_allowed(warehouse, user=None):
	"""Validate current user's location and POS before any teller side effects."""
	if not is_enabled():
		return None
	_require_assigned_location(warehouse, user)
	return assert_location_pos_open(warehouse)


def _previous_closing(warehouse):
	rows = frappe.get_all(
		"Custom POS Entry",
		filters={"warehouse": warehouse, "entry_type": "Closing", "status": ["in", ["Approved", "Warning"]]},
		fields=["name", "submitted_at", "session"],
		order_by="submitted_at desc, creation desc",
		limit_page_length=1,
	)
	if not rows:
		return None, {}
	entry = frappe.get_doc("Custom POS Entry", rows[0].name)
	return entry, {row.item_code: _decimal(row.counted_qty) for row in entry.counts}


def _inventory_snapshot(warehouse, settings):
	previous, previous_qty = _previous_closing(warehouse)
	raw = get_warehouse_denominations_stock(warehouse)
	currencies = {}
	for group in raw.values():
		currency = group.get("currency")
		if not currency:
			continue
		bucket = currencies.setdefault(currency, {
			"country": group.get("country") or currency,
			"currency": currency,
			"denominations": [],
			"expected_total": Decimal(0),
			"previous_close_total": Decimal(0),
		})
		for item in (group.get("notes") or []) + (group.get("coins") or []):
			face = _decimal(item.get("value"))
			if face <= 0:
				continue
			expected_qty = _decimal(item.get("actual_qty"))
			prior_qty = previous_qty.get(item["item_code"], Decimal(0))
			bucket["denominations"].append({
				"item_code": item["item_code"],
				"item_name": item.get("item_name") or item["item_code"],
				"denomination": _amount(face),
				"expected_qty": float(expected_qty),
				"expected_amount": _amount(face * expected_qty),
				"previous_closing_qty": float(prior_qty),
			})
			bucket["expected_total"] += face * expected_qty
			bucket["previous_close_total"] += face * prior_qty
	result = []
	for currency in sorted(currencies):
		bucket = currencies[currency]
		bucket["denominations"].sort(key=lambda row: (-row["denomination"], row["item_code"]))
		bucket["expected_total"] = _amount(bucket["expected_total"])
		bucket["previous_close_total"] = _amount(bucket["previous_close_total"])
		bucket["movement_since_previous_close"] = _amount(
			_decimal(bucket["expected_total"]) - _decimal(bucket["previous_close_total"])
		)
		bucket.update(_thresholds(settings, currency, warehouse))
		result.append(bucket)
	return result, previous


def _parse_counts(counts, catalog):
	if isinstance(counts, str):
		counts = json.loads(counts)
	if not isinstance(counts, list):
		frappe.throw("Enter a quantity for every denomination.")
	expected_items = {
		row["item_code"]: (currency["currency"], row)
		for currency in catalog for row in currency["denominations"]
	}
	actual = {}
	for row in counts:
		if not isinstance(row, dict):
			frappe.throw("Each denomination count must be a row.")
		code = row.get("item_code")
		if code not in expected_items or code in actual:
			frappe.throw(f"Invalid or duplicate denomination item: {code}")
		raw_qty = row.get("quantity", row.get("counted_qty"))
		if raw_qty is None or str(raw_qty).strip() == "":
			frappe.throw(f"Count every denomination, including zero: {code}")
		qty = _decimal(raw_qty)
		from moneygram.currency_stock import CURRENCIES, enabled
		fractional = enabled() and code in CURRENCIES
		if not qty.is_finite() or qty < 0 or (not fractional and qty != qty.to_integral_value()) or (fractional and qty != qty.quantize(Decimal("0.01"))):
			frappe.throw(f"Denomination quantity must be a nonnegative whole number: {code}")
		actual[code] = qty
	if set(actual) != set(expected_items):
		frappe.throw("Enter a count for every available currency and denomination.")
	return actual, expected_items


def _evaluate(catalog, counts, settings):
	actual, expected_items = _parse_counts(counts, catalog)
	rows = []
	summary = []
	worst = "normal"
	rank = {"normal": 0, "warning": 1, "approval": 2}
	for bucket in catalog:
		currency = bucket["currency"]
		physical_total = Decimal(0)
		expected_total = _decimal(bucket["expected_total"])
		mix_mismatch = False
		negative_stock = False
		for reference in bucket["denominations"]:
			code = reference["item_code"]
			qty = actual[code]
			face = _decimal(reference["denomination"])
			expected_qty = _decimal(reference["expected_qty"])
			if qty != expected_qty:
				mix_mismatch = True
			if expected_qty < 0:
				negative_stock = True
			physical_total += face * qty
			rows.append({
				"currency": currency,
				"item_code": code,
				"denomination": float(face),
				"expected_qty": float(expected_qty),
				"counted_qty": float(qty),
				"expected_amount": _amount(face * expected_qty),
				"counted_amount": _amount(face * qty),
				"variance_amount": _amount(face * (qty - expected_qty)),
				"previous_closing_qty": reference["previous_closing_qty"],
			})
		variance = physical_total - expected_total
		abs_variance = abs(variance)
		notify = _decimal(bucket["notify_threshold"])
		approval = _decimal(bucket["approval_threshold"])
		band = _variance_band(abs_variance, notify, approval, negative_stock, mix_mismatch, variance)
		if rank[band] > rank[worst]:
			worst = band
		summary.append({
			"country": bucket.get("country") or currency,
			"currency": currency,
			"expected_total": _amount(expected_total),
			"counted_total": _amount(physical_total),
			"variance": _amount(variance),
			"absolute_variance": _amount(abs_variance),
			"denomination_mismatch": mix_mismatch,
			"negative_stock": negative_stock,
			"band": band,
			"notify_threshold": float(notify),
			"approval_threshold": float(approval),
		})
	return rows, summary, worst


def _notify_managers(entry, band):
	if band == "normal":
		return
	try:
		users = frappe.get_all(
			"Has Role",
			filters={"role": "POS Manager", "parenttype": "User"},
			pluck="parent",
		)
		for user in set(users):
			frappe.get_doc({
				"doctype": "Notification Log",
				"for_user": user,
				"type": "Alert",
			"subject": f"Cash counter {entry.entry_type.lower()} {band} at {entry.warehouse}: {entry.name}",
				"document_type": "Custom POS Entry",
				"document_name": entry.name,
			}).insert(ignore_permissions=True)
	except Exception:
		frappe.log_error(frappe.get_traceback(), "Cash counter manager notification failed")


def _new_entry(session, entry_type, counts, remarks, transfer_to_vault=False):
	settings = get_settings()
	catalog, previous = _inventory_snapshot(session.warehouse, settings)
	rows, summary, band = _evaluate(catalog, counts, settings)
	if entry_type == "Closing" and session.opening_entry:
		opening = frappe.get_doc("Custom POS Entry", session.opening_entry)
		opening_totals = {}
		for row in opening.counts:
			opening_totals[row.currency] = opening_totals.get(row.currency, Decimal(0)) + _decimal(row.counted_amount)
		for row in summary:
			opening_total = opening_totals.get(row["currency"], Decimal(0))
			row["opening_total"] = _amount(opening_total)
			row["net_movement_since_opening"] = _amount(_decimal(row["expected_total"]) - opening_total)
	status = {"normal": "Approved", "warning": "Warning", "approval": "Pending Approval"}[band]
	entry = frappe.get_doc({
		"doctype": "Custom POS Entry",
		"entry_type": entry_type,
		"session": session.name,
		"warehouse": session.warehouse,
		"business_date": nowdate(),
		"status": status,
		"submitted_by": _current_user(),
		"submitted_at": now_datetime(),
		"counts": rows,
		"currency_summary_json": json.dumps(summary),
		"previous_closing_entry": previous.name if previous else None,
		"remarks": remarks,
		"transfer_to_vault": int(_bool(transfer_to_vault)),
	})
	entry.insert(ignore_permissions=True)
	_notify_managers(entry, band)
	return entry, summary, band


def _entry_result(entry, session, summary):
	return {
		"entry": entry.name,
		"session": session.name,
		"status": session.status.lower().replace(" ", "_"),
		"entry_status": entry.status,
		"approval_required": entry.status == "Pending Approval",
		"variance_summary": summary,
		# The variance is intentionally disclosed only after the physical count is
		# submitted.  It gives the teller a clear reconciliation result without
		# revealing the expected counter balance while they are counting.
		"denomination_variances": [row.as_dict() for row in entry.counts],
	}


def _blind_count_catalog(catalog):
	"""Return only the information a teller needs to perform a blind count."""
	return [
		{
			"country": bucket.get("country") or bucket["currency"],
			"currency": bucket["currency"],
			"denominations": [
				{
					"item_code": row["item_code"],
					"item_name": row["item_name"],
					"denomination": row["denomination"],
				}
				for row in bucket["denominations"]
			],
		}
		for bucket in catalog
	]


def _closing_count_catalog(catalog):
	"""Return the closing-count view, including the current available balance."""
	return [
		{
			"country": bucket.get("country") or bucket["currency"],
			"currency": bucket["currency"],
			"system_total": bucket["expected_total"],
			"denominations": [
				{
					"item_code": row["item_code"],
					"item_name": row["item_name"],
					"denomination": row["denomination"],
					"expected_qty": row["expected_qty"],
				}
				for row in bucket["denominations"]
			],
		}
		for bucket in catalog
	]


def _open_session(session, entry):
	session.status = "Open"
	session.opening_entry = entry.name
	session.opened_at = now_datetime()
	session.opened_by = entry.submitted_by
	session.save(ignore_permissions=True)


def submit_opening(warehouse, counts, remarks=None):
	if not is_enabled():
		frappe.throw("Cash counter is disabled in App Configuration.")
	_require_assigned_location(warehouse)
	_lock_location(warehouse)
	session = _active_session(warehouse)
	if session and session.status != "Opening Hard Stop":
		frappe.throw(f"Cash counter at {warehouse} already has an active session.")
	if not session:
		session = frappe.get_doc({
			"doctype": "Custom POS Session",
			"warehouse": warehouse,
			"business_date": nowdate(),
			"status": "Opening Hard Stop",
		}).insert(ignore_permissions=True)
	entry, summary, band = _new_entry(session, "Opening", counts, remarks)
	session.opening_entry = entry.name
	if band in ("normal", "warning"):
		_open_session(session, entry)
	else:
		session.status = "Opening Pending Approval"
		session.save(ignore_permissions=True)
	return _entry_result(entry, session, summary)


def start_closing(warehouse):
	if not is_enabled():
		frappe.throw("Cash counter is disabled in App Configuration.")
	_require_assigned_location(warehouse)
	_lock_location(warehouse)
	session = _active_session(warehouse)
	if not session or session.status != "Open":
		frappe.throw(f"No open cash counter session is available at {warehouse}.")
	session.status = "Closing"
	session.closing_started_by = _current_user()
	session.closing_started_at = now_datetime()
	session.save(ignore_permissions=True)
	return get_status(warehouse)


def cancel_closing(session):
	_current_user()
	doc = frappe.get_doc("Custom POS Session", session)
	_require_assigned_location(doc.warehouse)
	_lock_location(doc.warehouse)
	doc.reload()
	if doc.status != "Closing" or doc.closing_entry:
		frappe.throw("Closing cannot be cancelled after a count is submitted.")
	if doc.closing_started_by != frappe.session.user and not _is_manager():
		frappe.throw("Only the closing teller or an assigned manager can cancel this closing.", frappe.PermissionError)
	doc.status = "Open"
	doc.closing_started_by = None
	doc.closing_started_at = None
	doc.save(ignore_permissions=True)
	return get_status(doc.warehouse)


def _vault_transfer(session, entry):
	if not entry.transfer_to_vault:
		return None
	if any(row.counted_qty != row.expected_qty for row in entry.counts):
		frappe.throw("Vault transfer requires an exact denomination match or a separately approved stock reconciliation.")
	vault = frappe.db.get_value("Warehouse", session.warehouse, "custom_vault_warehouse")
	if not vault or not frappe.db.exists("Warehouse", vault):
		frappe.throw(f"No vault warehouse is mapped to {session.warehouse}.")
	company = frappe.db.get_value("Warehouse", session.warehouse, "company")
	stock_entry = frappe.get_doc({
		"doctype": "Stock Entry",
		"stock_entry_type": "Material Transfer",
		"company": company,
		"from_warehouse": session.warehouse,
		"to_warehouse": vault,
		"remarks": f"Cash counter closing {entry.name} for {session.warehouse}",
	})
	for row in entry.counts:
		if row.counted_qty <= 0:
			continue
		rate = frappe.db.get_value(
			"Bin", {"warehouse": session.warehouse, "item_code": row.item_code}, "valuation_rate"
		) or row.denomination
		stock_entry.append("items", {
			"item_code": row.item_code,
			"qty": row.counted_qty,
			"s_warehouse": session.warehouse,
			"t_warehouse": vault,
			"basic_rate": rate,
		})
	if not stock_entry.items:
		return None
	if frappe.get_meta("Stock Entry").has_field("custom_pos_session"):
		stock_entry.custom_pos_session = session.name
	stock_entry.insert(ignore_permissions=True)
	stock_entry.submit()
	return stock_entry.name


def _finalize_close(session, entry):
	vault_stock_entry = _vault_transfer(session, entry)
	session.status = "Closed"
	session.closing_entry = entry.name
	session.closed_at = now_datetime()
	session.closed_by = entry.submitted_by
	session.vault_stock_entry = vault_stock_entry
	session.save(ignore_permissions=True)


def submit_closing(session, counts, remarks=None, transfer_to_vault=False):
	if not is_enabled():
		frappe.throw("Cash counter is disabled in App Configuration.")
	doc = frappe.get_doc("Custom POS Session", session)
	_require_assigned_location(doc.warehouse)
	_lock_location(doc.warehouse)
	doc.reload()
	if doc.status not in ("Closing", "Closing Hard Stop"):
		frappe.throw("Start the closing count before submitting denomination quantities.")
	entry, summary, band = _new_entry(doc, "Closing", counts, remarks, transfer_to_vault)
	doc.closing_entry = entry.name
	if band in ("normal", "warning"):
		_finalize_close(doc, entry)
	else:
		doc.status = "Closing Pending Approval"
		doc.save(ignore_permissions=True)
	return _entry_result(entry, doc, summary)


def review_entry(entry, decision, remarks, incident_tellers=None):
	_require_manager()
	if decision not in ("approve", "approve_with_incident", "reject"):
		frappe.throw("Choose approve, approve_with_incident, or reject.")
	if not str(remarks or "").strip():
		frappe.throw("Manager remarks are required.")
	doc = frappe.get_doc("Custom POS Entry", entry)
	# Approval remains limited to managers assigned to this physical counter.
	_require_assigned_location(doc.warehouse)
	_lock_location(doc.warehouse)
	doc.reload()
	if doc.status != "Pending Approval":
		frappe.throw("This count is not awaiting manager approval.")
	if doc.submitted_by == frappe.session.user:
		frappe.throw("You cannot approve your own count.", frappe.PermissionError)
	session = frappe.get_doc("Custom POS Session", doc.session)
	if decision == "reject":
		doc.status = "Rejected"
		session.status = "Opening Hard Stop" if doc.entry_type == "Opening" else "Closing Hard Stop"
	else:
		doc.status = "Approved"
		if decision == "approve_with_incident":
			if isinstance(incident_tellers, str):
				incident_tellers = json.loads(incident_tellers)
			tellers = incident_tellers or [doc.submitted_by]
			if not isinstance(tellers, list) or not tellers or any(not frappe.db.exists("User", name) for name in tellers):
				frappe.throw("Select valid teller users for the incident.")
			incident = frappe.get_doc({
				"doctype": "Custom POS Incident",
				"entry": doc.name,
				"session": session.name,
				"warehouse": doc.warehouse,
				"tellers_json": json.dumps(tellers),
				"reason": remarks,
				"manager": frappe.session.user,
				"status": "Open",
			}).insert(ignore_permissions=True)
			doc.incident = incident.name
		if doc.entry_type == "Opening":
			_open_session(session, doc)
		else:
			_finalize_close(session, doc)
	doc.manager = frappe.session.user
	doc.manager_decision = {
		"approve": "Approve", "approve_with_incident": "Approve With Incident", "reject": "Reject"
	}[decision]
	doc.manager_remarks = remarks
	doc.reviewed_at = now_datetime()
	doc.save(ignore_permissions=True)
	session.save(ignore_permissions=True)
	return _entry_result(doc, session, json.loads(doc.currency_summary_json or "[]"))


def get_status(warehouse):
	if not is_enabled():
		return {"enabled": False, "status": "disabled", "warehouse": warehouse, "manager": _is_manager()}
	_require_assigned_location(warehouse)
	settings = get_settings()
	session = _active_session(warehouse)
	status = "needs_opening"
	if session:
		status = {
			"Opening Pending Approval": "pending_approval",
			"Opening Hard Stop": "hard_stop",
			"Open": "overdue" if _is_overdue(session, settings) else "open",
			"Closing": "closing",
			"Closing Pending Approval": "pending_approval",
			"Closing Hard Stop": "hard_stop",
		}[session.status]
	catalog, _previous = _inventory_snapshot(warehouse, settings)
	return {
		"enabled": True,
		"status": status,
		"warehouse": warehouse,
		"manager": _is_manager(),
		"max_open_days": settings["max_open_days"],
		"session": session,
		"opening_entry": session.opening_entry if session else None,
		"closing_entry": session.closing_entry if session else None,
		# Opening Count remains blind. Closing Count deliberately shows the current
		# location balance and pre-fills denominations at the teller's request.
		"currencies": _closing_count_catalog(catalog)
		if session and session.status in ("Closing", "Closing Hard Stop")
		else _blind_count_catalog(catalog),
	}


def get_manager_access(warehouse=None):
	"""Return only the manager/location permission needed to reveal manager UI.

	This deliberately avoids the inventory snapshot assembled by ``get_status``.
	"""
	user = _current_user()
	if not warehouse or not _is_manager(user):
		return {"manager": False, "warehouse": warehouse}
	assigned = get_user_assigned_warehouses(frappe.get_doc("User", user))
	has_location = any(row["warehouse"] == warehouse and row.get("warehouse_type") != "Vault" for row in assigned)
	return {"manager": has_location, "warehouse": warehouse}


def get_reviews(warehouse=None):
	_require_manager()
	user = _current_user()
	assigned = [
		row["warehouse"]
		for row in get_user_assigned_warehouses(frappe.get_doc("User", user))
		if row.get("warehouse") and row.get("warehouse_type") != "Vault"
	]
	if not assigned:
		frappe.throw("No cash counter locations are assigned to this manager.", frappe.PermissionError)
	filters = {"status": "Pending Approval"}
	if not warehouse or warehouse in ("__all__", "All Locations"):
		filters["warehouse"] = ["in", assigned]
	else:
		if warehouse not in assigned:
			frappe.throw(f"You are not assigned to cash counter location {warehouse}.", frappe.PermissionError)
		filters["warehouse"] = warehouse
	return frappe.get_all(
		"Custom POS Entry",
		filters=filters,
		fields=["name", "entry_type", "session", "warehouse", "submitted_by", "submitted_at", "remarks", "currency_summary_json"],
		order_by="submitted_at asc",
		limit_page_length=100,
	)


def get_report_entries(warehouse=None, search=None, status=None, entry_type=None, start=0, page_length=20):
	"""Manager-only paginated opening/closing report with denomination evidence."""
	_require_manager()
	start = max(0, cint(start or 0))
	page_length = min(max(1, cint(page_length or 20)), 100)
	search = str(search or "").strip()
	status = str(status or "").strip()
	entry_type = str(entry_type or "").strip()
	filters = {}
	if warehouse and warehouse not in ("__all__", "All Locations"):
		filters["warehouse"] = warehouse
	if entry_type in ("Opening", "Closing"):
		filters["entry_type"] = entry_type
	if status and status != "All":
		if status == "Approved with Incident":
			filters["status"] = "Approved"
			filters["manager_decision"] = "Approve With Incident"
		else:
			filters["status"] = status
	if search:
		filters["name"] = ["like", f"%{search}%"]
	rows = frappe.get_all(
		"Custom POS Entry",
		filters=filters,
		fields=["name"],
		order_by="submitted_at desc, creation desc",
		limit_start=start,
		limit_page_length=page_length,
	)
	result = []
	for row in rows:
		doc = frappe.get_doc("Custom POS Entry", row.name)
		result.append({
			"name": doc.name,
			"entry_type": doc.entry_type,
			"session": doc.session,
			"warehouse": doc.warehouse,
			"business_date": doc.business_date,
			"status": doc.status,
			"submitted_by": doc.submitted_by,
			"submitted_at": doc.submitted_at,
			"remarks": doc.remarks,
			"incident": doc.incident,
			"manager": doc.manager,
			"manager_decision": doc.manager_decision,
			"manager_remarks": doc.manager_remarks,
			"reviewed_at": doc.reviewed_at,
			"currency_summary": json.loads(doc.currency_summary_json or "[]"),
			"counts": [count.as_dict() for count in doc.counts],
		})
	location_filters = {} if not warehouse or warehouse in ("__all__", "All Locations") else {"warehouse": warehouse}
	incident_filters = {**location_filters, "status": "Approved", "manager_decision": "Approve With Incident"}
	return {
		"entries": result,
		"total": frappe.db.count("Custom POS Entry", filters=filters),
		"has_more": start + len(result) < frappe.db.count("Custom POS Entry", filters=filters),
		"summary": {
			"all": frappe.db.count("Custom POS Entry", filters=location_filters),
			"opening": frappe.db.count("Custom POS Entry", filters={**location_filters, "entry_type": "Opening"}),
			"closing": frappe.db.count("Custom POS Entry", filters={**location_filters, "entry_type": "Closing"}),
			"pending": frappe.db.count("Custom POS Entry", filters={**location_filters, "status": "Pending Approval"}),
			"incidents": frappe.db.count("Custom POS Entry", filters=incident_filters),
		},
	}


def get_entry(entry):
	user = _current_user()
	doc = frappe.get_doc("Custom POS Entry", entry)
	if not _is_manager():
		_require_assigned_location(doc.warehouse)
		if doc.submitted_by != user:
			frappe.throw("You can only view your own cash counter count.", frappe.PermissionError)
	result = doc.as_dict()
	result["currency_summary"] = json.loads(doc.currency_summary_json or "[]")
	return result


def _register_totals(entry_name):
	if not entry_name:
		return []
	doc = frappe.get_doc("Custom POS Entry", entry_name)
	totals = {}
	for row in doc.counts:
		bucket = totals.setdefault(row.currency, {"currency": row.currency, "quantity": 0, "value": 0})
		bucket["quantity"] += float(row.counted_qty or 0)
		bucket["value"] += float(row.counted_amount or 0)
	return sorted(totals.values(), key=lambda row: row["currency"])


def _denomination_currency(rows):
	for row in rows or []:
		match = re.match(r"\s*([A-Za-z]{3})\b", str(row.get("denomination") or ""))
		if match:
			return match.group(1).upper()
	return ""


def _transaction_status(doc):
	return "Cancelled" if cint(doc.docstatus) == 2 else "Paid" if cint(doc.docstatus) == 1 else "Draft"


def _session_transactions(session_name):
	transactions = []
	if frappe.db.has_column("Currency Exchange For Customer", "custom_pos_session"):
		for row in frappe.get_all("Currency Exchange For Customer", filters={"custom_pos_session": session_name}, fields=["name"]):
			doc = frappe.get_doc("Currency Exchange For Customer", row.name)
			from_currency = str(doc.my_currency or "").strip().upper() or _denomination_currency(doc.get("denomination"))
			to_currency = str(doc.send_or_receive_currency or "").strip().upper() or _denomination_currency(doc.get("receiver__gets"))
			transactions.append({
				"id": doc.sales_invoice_number or doc.purchase_invoice_number or doc.name,
				"source_document": doc.name,
				"category": "Retail Forex",
				"action": str(doc.exchange_type or "Exchange").title(),
				"from_currency": from_currency or "—",
				"to_currency": to_currency or "—",
				"foreign_value": float(doc.total_foreign_currency or 0),
				"local_value": float(doc.final_amount or doc.total_to_pay or 0),
				"status": _transaction_status(doc),
				"created_by": doc.owner,
				"created_at": doc.creation,
			})
	if frappe.db.has_column("Currency Exchange For Dealer", "custom_pos_session"):
		for row in frappe.get_all("Currency Exchange For Dealer", filters={"custom_pos_session": session_name}, fields=["name"]):
			doc = frappe.get_doc("Currency Exchange For Dealer", row.name)
			action = str(doc.exchange_type or "Exchange").title()
			local_currency = str(doc.local_currency or "FJD").upper()
			foreign_currency = str(doc.foreign_currency or doc.select_currency or "").upper() or "—"
			from_currency, to_currency = (foreign_currency, local_currency) if action.lower() == "buy" else (local_currency, foreign_currency)
			transactions.append({
				"id": doc.sales_invoice_number or doc.purchase_invoice_number or doc.name,
				"source_document": doc.name,
				"category": "Dealer Exchange",
				"action": action,
				"from_currency": from_currency,
				"to_currency": to_currency,
				"foreign_value": float(doc.total_foreign_currency or 0),
				"local_value": float(doc.final_amount or doc.need_to_pay or 0),
				"status": _transaction_status(doc),
				"created_by": doc.owner,
				"created_at": doc.creation,
			})
	if frappe.db.has_column("Money Transfer", "custom_pos_session"):
		for row in frappe.get_all("Money Transfer", filters={"custom_pos_session": session_name}, fields=["name"]):
			doc = frappe.get_doc("Money Transfer", row.name)
			action = str(doc.transfer_type or "Send").title()
			transactions.append({
				"id": doc.oet_code or doc.reference_number or doc.name,
				"source_document": doc.name,
				"category": "Money Transfer",
				"action": action,
				"from_currency": "—" if action.lower() == "receive" else "FJD",
				"to_currency": "FJD" if action.lower() == "receive" else "—",
				"foreign_value": 0,
				"local_value": float(str(doc.amount or 0).replace(",", "")),
				"status": _transaction_status(doc),
				"created_by": doc.owner,
				"created_at": doc.creation,
			})
	return sorted(transactions, key=lambda row: str(row["created_at"] or ""))


def get_register_day_end_report(from_date=None, to_date=None, warehouse=None):
	"""Return register sessions and their session-linked transactions for a date range."""
	user = _current_user()
	start_date = getdate(from_date or nowdate())
	end_date = getdate(to_date or from_date or nowdate())
	if start_date > end_date:
		frappe.throw("From date cannot be after To date.")
	all_locations = not warehouse or warehouse in ("All", "All Locations", "__all__")
	if all_locations:
		_require_manager()
	else:
		_require_assigned_location(warehouse, user)
	filters = {"business_date": ["between", [start_date, end_date]]}
	if not all_locations:
		filters["warehouse"] = warehouse
	sessions = frappe.get_all(
		"Custom POS Session",
		filters=filters,
		fields=["name", "warehouse", "business_date", "status", "opening_entry", "closing_entry", "opened_at", "opened_by", "closed_at", "closed_by"],
		order_by="opened_at desc, creation desc",
		limit_page_length=1000,
	)
	registers = []
	consolidated = {}
	for session in sessions:
		opening_doc = frappe.get_doc("Custom POS Entry", session.opening_entry) if session.opening_entry else None
		closing_doc = frappe.get_doc("Custom POS Entry", session.closing_entry) if session.closing_entry else None
		opening_totals = _register_totals(session.opening_entry)
		closing_totals = _register_totals(session.closing_entry)
		opening_by_currency = {row["currency"]: row for row in opening_totals}
		closing_by_currency = {row["currency"]: row for row in closing_totals}
		stock = []
		for currency in sorted(set(opening_by_currency) | set(closing_by_currency)):
			opening = opening_by_currency.get(currency, {})
			closing = closing_by_currency.get(currency, {})
			row = {
				"currency": currency,
				"opening_quantity": opening.get("quantity", 0),
				"opening_value": opening.get("value", 0),
				"closing_quantity": closing.get("quantity") if closing_doc else None,
				"closing_value": closing.get("value") if closing_doc else None,
			}
			row["value_difference"] = (row["closing_value"] - row["opening_value"]) if closing_doc else None
			stock.append(row)
			combined = consolidated.setdefault(currency, {"currency": currency, "opening_quantity": 0, "opening_value": 0, "closing_quantity": 0, "closing_value": 0})
			combined["opening_quantity"] += row["opening_quantity"]
			combined["opening_value"] += row["opening_value"]
			combined["closing_quantity"] += row["closing_quantity"] or 0
			combined["closing_value"] += row["closing_value"] or 0
		transactions = _session_transactions(session.name)
		activity = {}
		for transaction in transactions:
			key = (transaction["category"], transaction["action"], transaction["from_currency"], transaction["to_currency"])
			bucket = activity.setdefault(key, {"category": key[0], "action": key[1], "from_currency": key[2], "to_currency": key[3], "transactions": 0, "foreign_value": 0, "local_value": 0})
			bucket["transactions"] += 1
			bucket["foreign_value"] += transaction["foreign_value"]
			bucket["local_value"] += transaction["local_value"]
		registers.append({
			"session": session.name,
			"location": session.warehouse,
			"business_date": session.business_date,
			"status": session.status,
			"opened_at": session.opened_at,
			"opened_by": session.opened_by,
			"closed_at": session.closed_at,
			"closed_by": session.closed_by,
			"open_register": opening_doc.name if opening_doc else None,
			"open_status": opening_doc.status if opening_doc else None,
			"open_remarks": opening_doc.remarks if opening_doc else None,
			"close_register": closing_doc.name if closing_doc else None,
			"close_status": closing_doc.status if closing_doc else None,
			"close_remarks": closing_doc.remarks if closing_doc else None,
			"close_required": not bool(closing_doc),
			"currency_stock": stock,
			"activity_summary": list(activity.values()),
			"transactions": transactions,
		})
	return {"registers": registers, "consolidated_stock": sorted(consolidated.values(), key=lambda row: row["currency"]), "from_date": start_date, "to_date": end_date, "location": "All Locations" if all_locations else warehouse}
