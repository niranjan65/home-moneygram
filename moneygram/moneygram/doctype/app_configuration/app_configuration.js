// Copyright (c) 2026, Abhirup Singha and contributors
// For license information, please see license.txt

frappe.ui.form.on("App Configuration", {
    refresh: function (frm) {
        if (frappe.user.has_role('System Manager') && frm.fields_dict.currency_stock_controls) {
            const wrapper = frm.fields_dict.currency_stock_controls.$wrapper;
            wrapper.empty();
            $('<p>').text(frm.doc.currency_amount_mode ? 'Currency amounts are active. Reconcile every location before returning to denominations.' : 'Denomination stock is active. Preview balances before converting to currency amounts.').appendTo(wrapper);
            $('<button class="btn btn-primary">').text(frm.doc.currency_amount_mode ? 'Return to denominations' : 'Enable currency amounts').appendTo(wrapper).on('click', async () => {
                if (frm.is_dirty()) return frappe.msgprint('Save configuration changes first.');
                const response = await frappe.call('moneygram.currency_stock.preview_conversion');
                const preview = response.message;
                const dialog = new frappe.ui.Dialog({
                    title: preview.enabled ? 'Reconcile denomination balances' : 'Convert stock to currency amounts',
                    size: 'extra-large',
                    fields: [{ fieldname: 'balances', fieldtype: 'HTML' }],
                    primary_action_label: 'Confirm and convert stock',
                    primary_action: async () => {
                        const counts = [];
                        let valid = true;
                        dialog.fields_dict.balances.$wrapper.find('input[data-item]').each(function () {
                            if (this.value === '') valid = false;
                            counts.push({ warehouse: this.dataset.warehouse, item_code: this.dataset.item, qty: this.value });
                        });
                        if (!valid) return frappe.msgprint('Confirm every denomination quantity, including zero.');
                        dialog.disable_primary_action();
                        try {
                            await frappe.call({ method: 'moneygram.currency_stock.convert', args: { token: preview.token, counts: JSON.stringify(counts) }, freeze: true, freeze_message: 'Converting stock. Please wait…' });
                            dialog.hide();
                            await frm.reload_doc();
                            frappe.msgprint('Stock conversion completed. Refresh any open transaction screens.');
                        } finally { dialog.enable_primary_action(); }
                    }
                });
                const body = dialog.fields_dict.balances.$wrapper;
                $('<p>').text('All registers must be closed. Quantities and valuation will be transferred using linked Material Issue and Material Receipt entries.').appendTo(body);
                preview.balances.forEach(row => {
                    const section = $('<details class="mb-3 border rounded p-3">').appendTo(body);
                    $('<summary>').text(`${row.warehouse} — ${row.currency} ${row.balance.toFixed(2)}`).appendTo(section);
                    if (preview.enabled) {
                        const total = $('<p class="mt-2 font-weight-bold">').appendTo(section);
                        const update = () => {
                            let counted = 0;
                            section.find('input').each(function () { counted += Number(this.value || 0) * Number(this.dataset.value); });
                            total.text(`Counted ${row.currency} ${counted.toFixed(2)} · Difference ${(counted - row.balance).toFixed(2)}`);
                        };
                        row.denominations.forEach(d => {
                            const label = $('<label class="d-flex align-items-center justify-content-between mt-2">').text(`${row.currency} ${d.value}`).appendTo(section);
                            $('<input type="number" min="0" step="1" class="form-control" style="width:180px">').attr({'data-item': d.item_code, 'data-warehouse': row.warehouse, 'data-value': d.value}).appendTo(label).on('input', update);
                        });
                        update();
                    }
                });
                dialog.show();
            });
        }
        if (frappe.user.has_role('System Manager')) {
            const enabled = Boolean(Number(frm.doc.enable_custom_pos || 0));
            const label = enabled ? __('Disable Cash Counter') : __('Enable Cash Counter');
            frm.add_custom_button(label, () => {
                if (frm.is_dirty()) {
                    frappe.msgprint(__('Save threshold changes before changing the Cash Counter switch.'));
                    return;
                }
                const next = !enabled;
                const message = next
                    ? __('Enable Cash Counter opening, closing and transaction checks for all locations?')
                    : __('Disable Cash Counter transaction checks and post-login opening prompts? Existing count records will be retained.');
                frappe.confirm(message, () => {
                    frappe.call({
                        method: 'moneygram.custom_pos.api.set_enabled',
                        args: { enabled: next ? 1 : 0 },
                        freeze: true,
                        callback: () => frm.reload_doc(),
                    });
                });
            }, __('Cash Counter'));
        }
        frm.set_query('cash_account', function () {
            return {
                filters: {
                    'is_group': 0,
                    'account_type': 'Cash'
                }
            };
        });
        frm.set_query('accounts_for_commition_dr', function () {
            return {
                filters: {
                    'is_group': 0,
                    'root_type': "Income"
                }
            };
        });
        frm.set_query('accounts_for_transaction_dr', function () {
            return {
                filters: {
                    'is_group': 0,
                    'root_type': "Income"
                }
            };
        });
        frm.set_query('accounts_for_commition_cr', function () {
            return {
                filters: {
                    'is_group': 0,
                    'root_type': "asset"
                }
            };
        });
        frm.set_query('accounts_for_transaction_cr', function () {
            return {
                filters: {
                    'is_group': 0,
                    'root_type': "asset"
                }
            };
        });

        frm.set_query('defaul_out_warehouse', function () {
            return {
                filters: {
                    'is_group': 0
                }
            };
        });

        frm.set_query('warehouse', 'warehouse_accounts', function () {
            return {
                filters: {
                    'is_group': 0
                }
            };
        });
    },
});
