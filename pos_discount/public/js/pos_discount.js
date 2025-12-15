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
   INJECT DISCOUNT CALCULATOR UI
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

            <!-- Total Amount (Read-only, auto-filled) -->
            <div style="margin-bottom:12px;">
                <label style="font-size:13px;font-weight:600;color:#374151;display:block;margin-bottom:4px;">
                    Total Amount (د.إ)
                </label>
                <input type="number"
                       id="calc_total_amount"
                       class="form-control"
                       readonly
                       style="background:#e5e7eb;cursor:not-allowed;" />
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
                    style="width:100%;margin-bottom:12px;">
                Calculate & Apply Discount %
            </button>

            <!-- Result Display -->
            <div id="calc_result"
                 style="display:none;padding:12px;background:linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
                        border:2px solid #6ee7b7;border-radius:8px;margin-bottom:12px;">
                <p style="text-align:center;font-size:12px;color:#6b7280;margin:0 0 6px 0;">
                    Discount Percentage:
                </p>
                <p id="calc_percentage_value"
                   style="text-align:center;font-size:32px;font-weight:bold;color:#059669;margin:0 0 12px 0;">
                    0%
                </p>
                <div style="border-top:1px solid #6ee7b7;padding-top:8px;">
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:#6b7280;margin-bottom:4px;">
                        <span>Total:</span>
                        <span id="calc_display_total" style="font-weight:600;">د.إ 0.00</span>
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:#6b7280;margin-bottom:4px;">
                        <span>Discount:</span>
                        <span id="calc_display_discount" style="font-weight:600;">د.إ 0.00</span>
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:#059669;font-weight:bold;
                                border-top:1px solid #6ee7b7;padding-top:4px;margin-top:4px;">
                        <span>Final:</span>
                        <span id="calc_display_final">د.إ 0.00</span>
                    </div>
                </div>
            </div>

            <!-- Formula Display -->
            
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
   UPDATE TOTAL AMOUNT FROM POS
--------------------------------------------------------- */
function update_total_amount(pos) {
    const frm = pos.frm;
    if (!frm || !frm.doc) return;

    const total = frm.doc.grand_total || frm.doc.net_total || 0;
    const totalField = document.getElementById("calc_total_amount");
    
    if (totalField) {
        totalField.value = total.toFixed(2);
        console.log("✓ Total amount updated:", total.toFixed(2));
    }
}

/* ---------------------------------------------------------
   WATCH FOR CART CHANGES
--------------------------------------------------------- */
function watch_cart_changes(pos) {
    const frm = pos.frm;
    if (!frm) return;

    // Set up a periodic check for cart total changes
    let lastTotal = 0;
    
    setInterval(() => {
        if (frm.doc) {
            const currentTotal = frm.doc.grand_total || frm.doc.net_total || 0;
            
            if (currentTotal !== lastTotal) {
                lastTotal = currentTotal;
                update_total_amount(pos);
                console.log("✓ Cart changed, total updated to:", currentTotal.toFixed(2));
            }
        }
    }, 500); // Check every 500ms

    // Also hook into frappe's form events if available
    if (frm.doc) {
        // Listen for item additions/removals
        const originalRefresh = frm.refresh_field;
        frm.refresh_field = function(fieldname) {
            const result = originalRefresh.apply(this, arguments);
            if (fieldname === 'items' || fieldname === 'grand_total' || fieldname === 'net_total') {
                setTimeout(() => update_total_amount(pos), 100);
            }
            return result;
        };
    }

    console.log("✓ Cart change watcher initialized");
}

/* ---------------------------------------------------------
   CALCULATE AND APPLY DISCOUNT TO POS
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

    // Calculate percentage
    const percentage = (discountAmount / totalAmount) * 100;
    const finalAmount = totalAmount - discountAmount;

    // Display results
    document.getElementById("calc_percentage_value").textContent = percentage.toFixed(2) + '%';
    document.getElementById("calc_display_total").textContent = 'د.إ ' + totalAmount.toFixed(2);
    document.getElementById("calc_display_discount").textContent = 'د.إ ' + discountAmount.toFixed(2);
    document.getElementById("calc_display_final").textContent = 'د.إ ' + finalAmount.toFixed(2);

    // Show result box
    document.getElementById("calc_result").style.display = 'block';

    console.log('Calculation:', {
        total: totalAmount,
        discount: discountAmount,
        percentage: percentage.toFixed(2),
        final: finalAmount
    });

    // Apply the discount percentage to POS
    apply_discount_to_pos(pos, percentage);
}

/* ---------------------------------------------------------
   APPLY DISCOUNT PERCENTAGE TO POS FORM
--------------------------------------------------------- */
function apply_discount_to_pos(pos, percentage) {
    const frm = pos.frm;
    if (!frm || !frm.doc) {
        console.error("❌ POS form not available");
        frappe.show_alert({message: 'Could not apply discount to POS', indicator: 'red'});
        return;
    }

    try {
        console.log(`Applying ${percentage.toFixed(2)}% discount to POS`);

        // Set the additional discount percentage field
        frm.set_value("additional_discount_percentage", percentage);
        
        // Trigger field refresh to recalculate totals
        frm.refresh_field("additional_discount_percentage");
        
        // Also refresh the grand total to see the change
        setTimeout(() => {
            frm.refresh_field("grand_total");
            frm.refresh_field("discount_amount");
            
            // Update our calculator's total display
            update_total_amount(pos);
        }, 100);

        frappe.show_alert({
            message: `✓ Discount ${percentage.toFixed(2)}% applied successfully!`,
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
   STATUS MESSAGE
--------------------------------------------------------- */
function show_status(message, type) {
    const el = document.getElementById("discount_status");
    if (!el) return;

    el.textContent = message;
    el.style.display = "block";
    el.style.background = type === "success" ? "#d4edda" : "#f8d7da";
    el.style.color = type === "success" ? "#155724" : "#721c24";

    setTimeout(() => (el.style.display = "none"), 3000);
}

/* ---------------------------------------------------------
   INIT ON POS LOAD
--------------------------------------------------------- */
function init_pos_discount() {
    if (window.location.pathname.includes("point-of-sale")) {
        console.log("POS detected – initializing discount calculator");
        wait_for_pos(inject_discount_ui);
    }
}

init_pos_discount();

frappe.router.on("change", () => {
    init_pos_discount();
});

console.log("=== Discount Calculator Ready ===");