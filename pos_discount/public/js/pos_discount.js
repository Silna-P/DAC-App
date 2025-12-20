console.log("=== POS Discount Calculator Script Loaded ===");

/* ---------------------------------------------------------
   FIND POS INSTANCE (MULTI-SAFE)
--------------------------------------------------------- */
function find_pos_instance() {
    if (window.cur_pos?.frm) return window.cur_pos;
    if (frappe?.pages?.["point-of-sale"]?.pos) return frappe.pages["point-of-sale"].pos;
    if (frappe?.pos?.pos_cart?.frm) return frappe.pos.pos_cart;
    return null;
}

/* ---------------------------------------------------------
   WAIT UNTIL POS IS READY
--------------------------------------------------------- */
function wait_for_pos(callback, max_tries = 60) {
    let tries = 0;

    const interval = setInterval(() => {
        tries++;

        const pos = find_pos_instance();
        const ui_ready =
            document.querySelector(".pos-bill-wrapper") ||
            document.querySelector(".cart-container");

        if (pos && pos.frm && ui_ready) {
            clearInterval(interval);
            console.log(`✔ POS Ready after ${tries} tries`);
            callback(pos);
        }

        if (tries >= max_tries) {
            clearInterval(interval);
            console.error("❌ POS not detected");
        }
    }, 200);
}

/* ---------------------------------------------------------
   INJECT DISCOUNT CALCULATOR UI (NO PERCENTAGE DISPLAY)
--------------------------------------------------------- */
function inject_discount_ui(pos) {
    console.log("=== Injecting Discount Calculator UI ===");

    // Target the left side items container - try multiple selectors
    let itemsContainer = document.querySelector(".items-selector");
    
    if (!itemsContainer) {
        // Try to find the parent of "All Items" section
        const allItemsHeader = Array.from(document.querySelectorAll('*')).find(
            el => el.textContent.trim() === 'All Items' && el.tagName !== 'TITLE'
        );
        if (allItemsHeader) {
            itemsContainer = allItemsHeader.closest('.frappe-control') || 
                           allItemsHeader.closest('.pos-items-wrapper') ||
                           allItemsHeader.parentElement.parentElement;
        }
    }

    if (!itemsContainer) {
        // Last resort: find the left column container
        itemsContainer = document.querySelector('.col-md-6, .col-lg-6, .col-sm-6');
    }

    if (!itemsContainer) {
        console.error("❌ Items container not found. Trying main container...");
        // Fall back to main POS container
        itemsContainer = document.querySelector('.page-container') || 
                        document.querySelector('.container');
    }

    if (!itemsContainer) {
        console.error("❌ No suitable container found");
        return;
    }

    console.log("✓ Container found:", itemsContainer.className);

    // Remove old UI if exists
    document.getElementById("pos-discount-calculator")?.remove();

    const html = `
        <div id="pos-discount-calculator"
             style="margin:20px 0 0 0;padding:16px;border:1px solid #ddd;
                    border-radius:8px;background:#f9f9f9;max-width:100%;">

            <!-- Calculator Header -->
            <div style="display:flex;align-items:center;margin-bottom:12px;">
                <svg style="width:22px;height:22px;color:#2490ef;margin-right:8px;" 
                     viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="4" y="2" width="16" height="20" rx="2"></rect>
                    <line x1="8" y1="6" x2="16" y2="6"></line>
                    <line x1="8" y1="10" x2="16" y2="10"></line>
                    <line x1="8" y1="14" x2="16" y2="14"></line>
                </svg>
                <label style="font-weight:600;font-size:15px;color:#1f2937;margin:0;">
                    Discount Calculator
                </label>
            </div>

            <!-- Total Amount (Read-only, auto-filled from items total) -->
            <div style="margin-bottom:12px;">
                <label style="font-size:13px;font-weight:600;color:#374151;display:block;margin-bottom:4px;">
                    Total Amount (د.إ)
                </label>
                <input type="number"
                       id="calc_total_amount"
                       class="form-control"
                       readonly
                       style="background:#e5e7eb;cursor:not-allowed;font-weight:600;font-size:14px;" />
            </div>

            <!-- Discount Amount Input -->
            <div style="margin-bottom:12px;">
                <label style="font-size:13px;font-weight:600;color:#374151;display:block;margin-bottom:4px;">
                    Discount Amount (د.إ)
                </label>
                <input type="number"
                       id="calc_discount_amount"
                       class="form-control"
                       placeholder="Enter discount amount"
                       min="0"
                       step="0.01" />
            </div>

            <!-- Calculate Button -->
            <button id="calculate_percentage_btn"
                    class="btn btn-primary btn-sm"
                    style="width:100%;">
                Calculate & Apply Discount %
            </button>
        </div>
    `;

    // Create a wrapper div and insert the HTML
    const wrapper = document.createElement("div");
    wrapper.innerHTML = html;
    const calculatorElement = wrapper.firstElementChild;
    
    // Append calculator to the items container (left side, bottom)
    itemsContainer.appendChild(calculatorElement);
    
    console.log("✓ Calculator injected successfully");
    
    bind_calculator_events(pos);
}

/* ---------------------------------------------------------
   EVENT HANDLERS
--------------------------------------------------------- */
function bind_calculator_events(pos) {
    // Auto-fill total amount when calculator loads
    update_total_amount(pos);

    // Calculate percentage button
    document.getElementById("calculate_percentage_btn").addEventListener("click", () => {
        calculate_and_apply_discount(pos);
    });

    // Watch for cart changes and update total automatically
    watch_cart_changes(pos);
}

/* ---------------------------------------------------------
   UPDATE TOTAL AMOUNT FROM POS CART (ITEMS TOTAL ONLY)
--------------------------------------------------------- */
function update_total_amount(pos) {
    const frm = pos.frm;
    if (!frm || !frm.doc) return;

    // Calculate total from items only (before any discounts or taxes)
    let itemsTotal = 0;
    
    if (frm.doc.items && frm.doc.items.length > 0) {
        frm.doc.items.forEach(item => {
            // Sum up the amount of each item (qty * rate)
            const itemAmount = (item.amount || 0);
            itemsTotal += itemAmount;
        });
    }
    
    const totalField = document.getElementById("calc_total_amount");
    
    if (totalField) {
        totalField.value = itemsTotal.toFixed(2);
        console.log("✓ Total amount updated from items:", itemsTotal.toFixed(2), `(${frm.doc.items ? frm.doc.items.length : 0} items)`);
    }
}

/* ---------------------------------------------------------
   WATCH FOR CART CHANGES (REAL-TIME UPDATES)
--------------------------------------------------------- */
function watch_cart_changes(pos) {
    const frm = pos.frm;
    if (!frm) return;

    // Store last known values to detect changes
    let lastItemsTotal = 0;
    let lastItemCount = 0;
    let lastItemsSnapshot = '';
    
    // Periodic check for cart changes (every 200ms for better responsiveness)
    const checkInterval = setInterval(() => {
        if (frm.doc && frm.doc.items) {
            // Calculate current items total
            let currentItemsTotal = 0;
            let itemsSnapshot = '';
            
            frm.doc.items.forEach(item => {
                currentItemsTotal += (item.amount || 0);
                // Create snapshot including item details for better change detection
                itemsSnapshot += `${item.item_code}:${item.qty}:${item.rate}:${item.amount},`;
            });
            
            const currentItemCount = frm.doc.items.length;
            
            // Update if items total changed OR item count changed OR items snapshot changed
            if (currentItemsTotal !== lastItemsTotal || 
                currentItemCount !== lastItemCount || 
                itemsSnapshot !== lastItemsSnapshot) {
                
                lastItemsTotal = currentItemsTotal;
                lastItemCount = currentItemCount;
                lastItemsSnapshot = itemsSnapshot;
                
                update_total_amount(pos);
                console.log("✓ Cart changed - Items:", currentItemCount, "Items Total:", currentItemsTotal.toFixed(2));
            }
        }
    }, 200);

    // Also hook into Frappe's field refresh events
    if (frm.doc) {
        const originalRefresh = frm.refresh_field;
        frm.refresh_field = function(fieldname) {
            const result = originalRefresh.apply(this, arguments);
            
            // Update on any cart-related field change
            if (fieldname === 'items' || 
                fieldname === 'grand_total' || 
                fieldname === 'net_total' ||
                fieldname === 'total' ||
                fieldname === 'discount_amount') {
                setTimeout(() => update_total_amount(pos), 50);
            }
            
            return result;
        };
        
        // Watch for quantity field changes in items table
        if (frm.fields_dict.items && frm.fields_dict.items.grid) {
            const grid = frm.fields_dict.items.grid;
            
            // Hook into grid refresh to catch quantity changes
            const originalGridRefresh = grid.refresh;
            if (originalGridRefresh) {
                grid.refresh = function() {
                    const result = originalGridRefresh.apply(this, arguments);
                    setTimeout(() => update_total_amount(pos), 50);
                    return result;
                };
            }
        }
    }

    // Listen to item table changes
    if (frm.fields_dict.items && frm.fields_dict.items.grid) {
        const grid = frm.fields_dict.items.grid;
        
        // Override grid's add_new_row to detect additions
        const originalAddRow = grid.add_new_row;
        grid.add_new_row = function() {
            const result = originalAddRow.apply(this, arguments);
            setTimeout(() => update_total_amount(pos), 100);
            return result;
        };

        // Override grid_rows operations to detect any item changes
        const originalMakeRow = grid.make_row;
        if (originalMakeRow) {
            grid.make_row = function(doc) {
                const row = originalMakeRow.apply(this, arguments);
                
                // Watch for changes in this specific row
                if (row && row.doc) {
                    // Override the row's refresh to catch quantity changes
                    const originalRowRefresh = row.refresh;
                    if (originalRowRefresh) {
                        row.refresh = function() {
                            const result = originalRowRefresh.apply(this, arguments);
                            setTimeout(() => update_total_amount(pos), 50);
                            return result;
                        };
                    }
                }
                
                return row;
            };
        }

        // Override remove_row to detect deletions
        const originalRemoveRow = grid.grid_rows_by_docname;
        if (originalRemoveRow) {
            Object.values(originalRemoveRow).forEach(row => {
                if (row.remove) {
                    const originalRemove = row.remove;
                    row.remove = function() {
                        const result = originalRemove.apply(this, arguments);
                        setTimeout(() => update_total_amount(pos), 100);
                        return result;
                    };
                }
            });
        }
    }

    console.log("✓ Real-time cart change watcher initialized");
}

/* ---------------------------------------------------------
   CALCULATE AND APPLY DISCOUNT TO POS (NO UI DISPLAY)
--------------------------------------------------------- */
function calculate_and_apply_discount(pos) {
    const totalAmount = parseFloat(document.getElementById("calc_total_amount").value);
    const discountAmount = parseFloat(document.getElementById("calc_discount_amount").value);

    // Validation
    if (!totalAmount || totalAmount <= 0) {
        frappe.show_alert({message: 'Total amount is zero. Add items to cart first.', indicator: 'red'});
        return;
    }

    if (!discountAmount || discountAmount <= 0) {
        frappe.show_alert({message: 'Please enter a valid discount amount', indicator: 'red'});
        return;
    }

    if (discountAmount > totalAmount) {
        frappe.show_alert({message: 'Discount cannot be greater than total amount', indicator: 'red'});
        return;
    }

    // Calculate percentage based on items total
    const percentage = (discountAmount / totalAmount) * 100;
    const finalAmount = totalAmount - discountAmount;

    console.log('Calculation:', {
        itemsTotal: totalAmount,
        discount: discountAmount,
        percentage: percentage.toFixed(2),
        finalAmount: finalAmount.toFixed(2)
    });

    // Apply the discount percentage to POS (no UI display)
    apply_discount_to_pos(pos, percentage, discountAmount);
}

/* ---------------------------------------------------------
   APPLY DISCOUNT PERCENTAGE TO POS FORM
--------------------------------------------------------- */
function apply_discount_to_pos(pos, percentage, discountAmount) {
    const frm = pos.frm;
    if (!frm || !frm.doc) {
        console.error("❌ POS form not available");
        frappe.show_alert({message: 'Could not apply discount to POS', indicator: 'red'});
        return;
    }

    try {
        console.log(`Applying ${percentage.toFixed(2)}% discount (${discountAmount.toFixed(2)} د.إ) to POS`);

        // Set the additional discount percentage field
        frm.set_value("additional_discount_percentage", percentage);
        
        // Trigger field refresh to recalculate totals
        frm.refresh_field("additional_discount_percentage");
        
        // Refresh all related fields to see the changes
        setTimeout(() => {
            frm.refresh_field("grand_total");
            frm.refresh_field("discount_amount");
            frm.refresh_field("net_total");
            frm.refresh_field("total");
            
            // Update our calculator's total display after discount is applied
            setTimeout(() => update_total_amount(pos), 100);
        }, 100);

        // Show success message with discount amount
        frappe.show_alert({
            message: `✓ Discount ${discountAmount.toFixed(2)} د.إ (${percentage.toFixed(2)}%) applied successfully!`,
            indicator: 'green'
        });

        console.log("✓ Discount applied successfully");

    } catch (error) {
        console.error("❌ Error applying discount:", error);
        frappe.show_alert({
            message: 'Error applying discount: ' + error.message,
            indicator: 'red'
        });
    }
}

/* ---------------------------------------------------------
   CLEAR DISCOUNT INPUT ON NEW ORDER
--------------------------------------------------------- */
function clear_discount_input() {
    const discountField = document.getElementById("calc_discount_amount");
    if (discountField) {
        discountField.value = "";
        console.log("✓ Discount input cleared for new order");
    }
}

/* ---------------------------------------------------------
   WATCH FOR NEW ORDER CREATION
--------------------------------------------------------- */
function watch_new_order(pos) {
    const frm = pos.frm;
    if (!frm) return;

    // Store the last invoice name to detect new orders
    let lastInvoiceName = frm.doc.name;

    // Check periodically for new order
    setInterval(() => {
        if (frm.doc && frm.doc.name !== lastInvoiceName) {
            console.log("✓ New order detected:", frm.doc.name);
            lastInvoiceName = frm.doc.name;
            
            // Clear the discount input field
            clear_discount_input();
            
            // Update total amount for new order
            update_total_amount(pos);
        }
    }, 500);

    console.log("✓ New order watcher initialized");
}

/* ---------------------------------------------------------
   INIT ON POS LOAD
--------------------------------------------------------- */
function init_pos_discount() {
    if (window.location.pathname.includes("point-of-sale")) {
        console.log("POS detected – initializing discount calculator");
        wait_for_pos((pos) => {
            inject_discount_ui(pos);
            watch_new_order(pos);
        });
    }
}

init_pos_discount();

frappe.router.on("change", () => {
    init_pos_discount();
});

console.log("=== Discount Calculator Ready ===");