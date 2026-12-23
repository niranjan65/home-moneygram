app_name = "moneygram"
app_title = "Moneygram"
app_publisher = "Abhirup Singha"
app_description = "moneygram"
app_email = "abhirup.s@anantdv.com"
app_license = "mit"

# Apps
# ------------------

# required_apps = []

# Each item in the list will be shown as an app in the apps page
# add_to_apps_screen = [
# 	{
# 		"name": "moneygram",
# 		"logo": "/assets/moneygram/logo.png",
# 		"title": "Moneygram",
# 		"route": "/moneygram",
# 		"has_permission": "moneygram.api.permission.has_app_permission"
# 	}
# ]

# Includes in <head>
# -----------------

# include js, css files in header of desk.html
# app_include_css = "/assets/moneygram/css/moneygram.css"
app_include_js = "/assets/moneygram/js/warehouse_core_filters.js"

# include js, css files in header of web template
# web_include_css = "/assets/moneygram/css/moneygram.css"
# web_include_js = "/assets/moneygram/js/moneygram.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "moneygram/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Svg Icons
# ------------------
# include app icons in desk
# app_include_icons = "moneygram/public/icons.svg"

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# 	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Jinja
# ----------

# add methods and filters to jinja environment
# jinja = {
# 	"methods": "moneygram.utils.jinja_methods",
# 	"filters": "moneygram.utils.jinja_filters"
# }

# Installation
# ------------

# before_install = "moneygram.install.before_install"
# after_install = "moneygram.install.after_install"

# Uninstallation
# ------------

# before_uninstall = "moneygram.uninstall.before_uninstall"
# after_uninstall = "moneygram.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "moneygram.utils.before_app_install"
# after_app_install = "moneygram.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "moneygram.utils.before_app_uninstall"
# after_app_uninstall = "moneygram.utils.after_app_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "moneygram.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
# 	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
# 	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# DocType Class
# ---------------
# Override standard doctype classes

# override_doctype_class = {
# 	"ToDo": "custom_app.overrides.CustomToDo"
# }

# Document Events
# ---------------
# Hook on document methods and events

# doc_events = {
# 	"*": {
# 		"on_update": "method",
# 		"on_cancel": "method",
# 		"on_trash": "method"
# 	}
# }

# Scheduled Tasks
# ---------------

# scheduler_events = {
# 	"all": [
# 		"moneygram.tasks.all"
# 	],
# 	"daily": [
# 		"moneygram.tasks.daily"
# 	],
# 	"hourly": [
# 		"moneygram.tasks.hourly"
# 	],
# 	"weekly": [
# 		"moneygram.tasks.weekly"
# 	],
# 	"monthly": [
# 		"moneygram.tasks.monthly"
# 	],
# }

# Testing
# -------

# before_tests = "moneygram.install.before_tests"

# Overriding Methods
# ------------------------------
#
# override_whitelisted_methods = {
# 	"frappe.desk.doctype.event.event.get_events": "moneygram.event.get_events"
# }
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# 	"Task": "moneygram.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["moneygram.utils.before_request"]
# after_request = ["moneygram.utils.after_request"]

# Job Events
# ----------
# before_job = ["moneygram.utils.before_job"]
# after_job = ["moneygram.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# 	{
# 		"doctype": "{doctype_1}",
# 		"filter_by": "{filter_by}",
# 		"redact_fields": ["{field_1}", "{field_2}"],
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_2}",
# 		"filter_by": "{filter_by}",
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_3}",
# 		"strict": False,
# 	},
# 	{
# 		"doctype": "{doctype_4}"
# 	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# 	"moneygram.auth.validate"
# ]

# Automatically update python controller files with type annotations for this app.
# export_python_type_annotations = True

# default_log_clearing_doctypes = {
# 	"Logging DocType Name": 30  # days to retain logs
# }

doctype_js = {
    "User": "public/js/user.js",
    "Warehouse": "public/js/warehouse.js",
}
doctype_tree_js = {"Warehouse": "public/js/warehouse_tree.js"}

on_session_creation = [
    "moneygram.api.ensure_user_notification_settings"
]


doc_events = {
    "App Configuration": {"validate": "moneygram.currency_stock.validate_config"},
    "Stock Ledger Entry": {"before_insert": "moneygram.currency_stock.guard_ledger"},
    "Customer": {
        "after_insert": "moneygram.moneygram.api.sync_supplier_fields.sync_supplier_on_customer_save",
        "on_update": "moneygram.moneygram.api.sync_supplier_fields.sync_supplier_on_customer_save"
    },
    "User": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_user_warehouses"
    },
    "Warehouse": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_warehouse_parent"
    },
    "Stock Entry": {
        "before_submit": "moneygram.currency_stock.stock_entry_remarks",
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_transaction_warehouses"
    },
    "Sales Invoice": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_transaction_warehouses"
    },
    "Purchase Invoice": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_transaction_warehouses"
    },
    "Stock Reconciliation": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_transaction_warehouses"
    },
    "Delivery Note": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_transaction_warehouses"
    },
    "Purchase Receipt": {
        "validate": "moneygram.moneygram.api.warehouse_validation.validate_transaction_warehouses"
    },
    "Currency Master Data": {
        # "on_update": "moneygram.moneygram.api.update_item_prices.update_item_prices",
        "on_submit": "moneygram.moneygram.api.update_item_prices.update_item_prices"
    },
    # "Currency Exchange For Customer": {
    #     "on_submit": "moneygram.moneygram.doctype.currency_exchange_for_customer.currency_exchange_for_customer.before_submit",
    #     "before_save": "moneygram.moneygram.doctype.currency_exchange_for_customer.currency_exchange_for_customer.before_save"
    # },
    "Currency Exchange For Dealer": {
        "on_submit": "moneygram.moneygram.doctype.currency_exchange_for_dealer.currency_exchange_for_dealer.before_submit",
        "on_cancel": "moneygram.moneygram.doctype.currency_exchange_for_dealer.currency_exchange_for_dealer.on_cancel",
    },
    "Currency Exchange For Customer": {
        "on_cancel": "moneygram.rbf.events.release_currency_exchange_allowance"
    },
    "MoneyGram Invoice Import Entry": {
        "on_cancel": "moneygram.moneygram.api.process_moneygram_excel.on_cancel"
    },
    "Money Transfer": {
        "on_submit": "moneygram.moneygram.doctype.money_transfer.money_transfer.before_submit",
        # "before_save": "moneygram.moneygram.doctype.money_transfer.money_transfer.before_submit"
    },
    "Payment Entry": {
        "on_submit": "moneygram.moneygram.api.payment_entry_customer_balance.on_submit_payment_entry",
        "on_cancel": "moneygram.moneygram.api.payment_entry_customer_balance.on_cancel_payment_entry"
    }

}
override_doctype_class = {
    "Price List": "moneygram.moneygram.override.price_list.CustomPriceList",
    # "Price List" : "moneygram.moneygram.override.price_list.prevent_warehouse_change"
}
scheduler_events = {
    "daily_long": [
        "moneygram.sanctions.importer.refresh_official_list_scheduled"
    ],
    "cron": {
        # Runs every day from 28 to 31 at 00:00; function itself checks if it's really the last day.
        "0 0 28-31 * *": [
            "moneygram.tasks.last_day_of_month_scheduler"
        ],
        "0 23 * * *": [
            "moneygram.report.daily_document_register.daily_document.send_daily_document_register_email",
            "moneygram.report.user_activity_summary.daily_user_activity.send_daily_user_activity_email",
        ]
    }
}

CURRENCY_ITEM_GROUPS = [
    "Australia",
    "Canada",
    "Euro",
    "Fiji",
    "French Pacific",
    "HongKong",
    "Japan",
    "Korea",
    "New Zealand",
    "Papua New Guinea",
    "Samoa",
    "Singapore",
    "Switzerland",
    "Tonga",
    "UK",
    "USA",
    "Vanuatu",
]

fixtures = [
    {
        # Master values used by ERPNext Warehouse.warehouse_type.
        "dt": "Warehouse Type",
    },
    {
        # Only the branch/vault leaf Cash Accounts referenced by
        # App Configuration > Warehouse Cash Accounts. Do not export the
        # complete chart of accounts or any accounting transactions.
        "dt": "Account",
        "filters": [
            ["company", "=", "MH Money Express"],
            ["account_type", "=", "Cash"],
            ["is_group", "=", 0],
            ["name", "like", "MMEL% - MME"],
        ],
    },
    {
        # Complete production location tree; stock quantities and ledger entries
        # are deliberately not fixtures.
        "dt": "Warehouse",
        "filters": [["company", "=", "MH Money Express"]],
    },
    {
        "dt": "Customer Group",
        "filters": [["name", "in", ["Dealer", "Warehouse Branch", "Warehouse Vault"]]],
    },
    {
        "dt": "Supplier Group",
        "filters": [["name", "in", ["Warehouse Branch", "Warehouse Vault"]]],
    },
    {
        "dt": "Role",
        "filters": [["name", "in", ["POS Manager", "RBF Compliance Officer"]]],
    },
    {
        # Currency is the parent group; the remaining groups identify each
        # supported country's denomination catalogue.
        "dt": "Item Group",
        "filters": [["name", "in", ["Currency", *CURRENCY_ITEM_GROUPS]]],
    },
    {
        "dt": "Item Attribute",
        "filters": [["name", "in", ["Banknotes", "Coin", "Currency Code"]]],
    },
    {
        # Includes the 17 templates and all physical note/coin variants.
        "dt": "Item",
        "filters": [["item_group", "in", ["Currency", *CURRENCY_ITEM_GROUPS]]],
    },
    {
        # Import after the mapped Account masters exist.
        "dt": "App Configuration",
    },
    {
        # Branch-specific price lists used by retail and Dealer Exchange.
        "dt": "Price List",
        "filters": [["custom_warehouse", "is", "set"]],
    },
    {
        # Stable FJD denomination prices are safe to migrate. Foreign exchange
        # rates remain operational data and must come from approved daily
        # Currency Master Data so deployments never overwrite live rates.
        "dt": "Item Price",
        "filters": [
            ["item_code", "like", "FJD %"],
            ["custom_warehouse", "is", "set"],
        ],
    },
    {
        "dt": "Custom Field",
        "filters": [
            [
                "dt",
                "in",
                [
                    "Customer",
                    "Item",
                    "Item Attribute Value",
                    "Item Price",
                    "Payment Entry",
                    "Price List",
                    "Sales Invoice",
                    "Stock Entry",
                    "Country",
                    "Currency Master Data",
                    "Warehouse",
                    "Supplier",
                    "User",
                ],
            ]
        ],
    },
    {
        "dt": "Property Setter",
        "filters": [
            [
                "doc_type",
                "in",
                [
                    "Customer",
                    "Delivery Note",
                    "Delivery Note Item",
                    "Item",
                    "Item Price",
                    "Payment Entry",
                    "Price List",
                    "Purchase Invoice",
                    "Purchase Invoice Item",
                    "Purchase Receipt",
                    "Purchase Receipt Item",
                    "Sales Invoice",
                    "Sales Invoice Item",
                    "Stock Entry",
                    "Stock Entry Detail",
                    "Stock Reconciliation Item",
                    "User",
                    "Warehouse",
                ],
            ]
        ],
    },
    # {
    #     "dt":"User"
    # }
]


# Enrich successful standard Frappe login responses without exposing API credentials.
after_request = ["moneygram.moneygram.api.session_login.add_login_details"]

after_migrate = [
    "moneygram.setup.ensure_user_fields",
    "moneygram.setup.ensure_production_defaults",
    "moneygram.setup.ensure_fjd_item_prices",
    "moneygram.rbf.setup.seed_defaults",
    "moneygram.custom_pos.setup.ensure_custom_pos_setup",
]
