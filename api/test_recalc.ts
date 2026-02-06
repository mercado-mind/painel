
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const supabase = createClient(supabaseUrl, supabaseKey);

async function testRecalc() {
    // 1. Get an owner with items
    const { data: item } = await supabase.from('item_pricing').select('owner_id').limit(1).single();
    if (!item) { console.log("No items found"); return; }

    const ownerId = item.owner_id;
    console.log("Testing Recalc for Owner:", ownerId);

    // 2. Get current price/tax for an item
    const { data: before } = await supabase.from('item_pricing').select('*').eq('owner_id', ownerId).limit(1).single();
    console.log("Before Tax Amount:", before.tax_amount, "Profit:", before.profit);

    // 3. Simulate recalculation call
    const newTaxRate = 15; // 15%
    const finalPrice = before.final_price || 0;
    const costPrice = before.cost_price || 0;
    const mlFee = before.ml_fee || 0;
    const shippingCost = before.shipping_cost || 0;

    const expectedTaxAmount = parseFloat(((finalPrice * newTaxRate) / 100).toFixed(2));
    const expectedProfit = parseFloat((finalPrice - (costPrice + mlFee + expectedTaxAmount + shippingCost)).toFixed(2));

    console.log(`Expected with ${newTaxRate}%: Tax=${expectedTaxAmount}, Profit=${expectedProfit}`);

    // Call the service (importing it here)
    const { MLPriceService } = await import("./src/services/mlPriceService");
    await MLPriceService.recalculateAllForOwner(ownerId, newTaxRate);

    // 4. Check after
    const { data: after } = await supabase.from('item_pricing').select('*').eq('id', before.id).single();
    console.log("After Tax Amount:", after.tax_amount, "Profit:", after.profit);

    if (after.tax_amount === expectedTaxAmount) {
        console.log("SUCCESS: Values updated correctly in DB!");
    } else {
        console.log("FAILURE: Values did NOT match expected!");
    }
}

testRecalc();
