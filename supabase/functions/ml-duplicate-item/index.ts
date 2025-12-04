import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Simple in-memory caches (best-effort) to reduce external API calls between warm invocations
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const categoryAttributesCache = new Map<string, { data: any; timestamp: number }>();
const sizeGridCache = new Map<string, { data: any; timestamp: number }>();

// Helper to check if a conditional attribute is active
function isConditionalActive(attrId: string, payload: any): boolean {
  // Handle EMPTY_{X}_REASON pattern - these are only required when X is missing
  const emptyReasonMatch = attrId.match(/^EMPTY_(.+)_REASON$/);
  if (emptyReasonMatch) {
    const baseAttrId = emptyReasonMatch[1];
    // Check if base attribute exists and has value
    const baseAttr = payload.attributes?.find((a: any) => a.id === baseAttrId);
    const hasBaseValue = baseAttr && (baseAttr.value_name || baseAttr.value_id);
    // EMPTY_X_REASON is only active (required) when X is missing
    const isActive = !hasBaseValue;
    console.log(`  Conditional check for ${attrId}: base ${baseAttrId} present=${!!hasBaseValue}, active=${isActive}`);
    return isActive;
  }
  
  // Default: treat as active if we can't determine the condition
  return true;
}

// Helper function to classify attributes based on their usage context
function classifyAttribute(
  attrId: string, 
  attrDef: any, 
  hasVariations: boolean,
  isRequired: boolean = false
): 'GLOBAL' | 'VARIATION_COMBINATION' | 'VARIATION_SPECIFIC' | 'FORBIDDEN' {
  // 1. Atributos proibidos (nunca enviar)
  const forbiddenAttributes = [
    'FAMILY_ID', 'PARENT_SKU', 'PRODUCT_IDENTIFIER',
    'HAZMAT_TRANSPORTABILITY', 'IS_DANGEROUS_GOOD',
    'IS_TOM_BRAND', 'IS_EMERGING_BRAND', 'IS_HIGHLIGHT_BRAND',
    'FILTRABLE_GENDER', 'AGE_GROUP'
  ];
  
  if (forbiddenAttributes.includes(attrId)) {
    return 'FORBIDDEN';
  }
  
  // 2. Atributos read_only (catalog_required DEVE ser mantido!)
  if (attrDef?.tags?.read_only) {
    return 'FORBIDDEN';
  }
  
  // 3. CRITICAL: Atributos obrigatórios SEMPRE devem estar no nível global
  // Mesmo que sejam usados em variações, o ML exige que estejam na lista base
  if (isRequired) {
    console.log(`  ✅ ${attrId} é OBRIGATÓRIO - mantendo como GLOBAL`);
    return 'GLOBAL';
  }
  
  // 4. Se o anúncio TEM variações:
  if (hasVariations) {
    // Atributos de variação específica (vão em variations[].attributes)
    const variationSpecific = ['GTIN', 'SELLER_SKU', 'SIZE_GRID_ROW_ID'];
    if (variationSpecific.includes(attrId)) {
      return 'VARIATION_SPECIFIC';
    }
    
    // Atributos que aparecem em combinations são de variação (MODEL removido!)
    const variationCombinationAttrs = ['COLOR', 'SIZE', 'PATTERN_NAME'];
    if (variationCombinationAttrs.includes(attrId)) {
      return 'VARIATION_COMBINATION';
    }
    
    // Atributos de combinação (vão em attribute_combinations)
    if (attrDef?.tags?.allow_variations) {
      return 'VARIATION_COMBINATION';
    }
  }
  
  // 5. Atributos globais (safe para o nível attributes)
  return 'GLOBAL';
}

// ========== DUPLICATE ITEM WITH VARIATIONS ==========
async function duplicateItemWithVariations(
  itemData: any,
  accessToken: string,
  new_title: string,
  gtin?: string,
  custom_sku?: string,
  owner_id?: string,
  variation_skus?: Record<string, string>
) {
  try {
    console.log('[VARIATIONS] Starting duplication for item with variations');
    console.log(`[VARIATIONS] Original item has ${itemData.variations?.length || 0} variations`);

    // 0. Fetch item description (same logic as simple items)
    console.log(`[VARIATIONS] Fetching item description for ${itemData.id}...`);
    const descResponse = await fetch(`https://api.mercadolibre.com/items/${itemData.id}/description`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    let description = "";
    if (descResponse.ok) {
      const descData = await descResponse.json();
      description = descData.plain_text || descData.text || "";
      console.log("[VARIATIONS] Description fetched successfully");
    } else {
      console.log("[VARIATIONS] No description found or error fetching description");
    }

    // 1. Fetch category attributes to filter non-modifiable ones
    console.log(`[VARIATIONS] Fetching category attributes for ${itemData.category_id}...`);
    const categoryResponse = await fetch(
      `https://api.mercadolibre.com/categories/${itemData.category_id}/attributes`,
      {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      }
    );

    let categoryAttributes: any[] = [];
    let modifiableAttributesSet = new Set<string>();
    let requiredAttributesSet = new Set<string>();
    let nonModifiableAttributesSet = new Set<string>();

    if (categoryResponse.ok) {
      categoryAttributes = await categoryResponse.json();
      
      // Build sets of modifiable, required, and non-modifiable attributes
      categoryAttributes.forEach((attr: any) => {
        const isReadOnly = attr.tags?.read_only === true;
        const isFixed = attr.tags?.fixed === true;
        const isHidden = attr.tags?.hidden === true;
        const isRequired = attr.tags?.required === true;
        
        if (isRequired) {
          requiredAttributesSet.add(attr.id);
        }
        
        // Non-modifiable: read_only, fixed, or specific problematic ones
        if (isReadOnly || isFixed) {
          nonModifiableAttributesSet.add(attr.id);
        } else {
          modifiableAttributesSet.add(attr.id);
        }
      });

      console.log(`[VARIATIONS] Category has ${categoryAttributes.length} attributes`);
      console.log(`[VARIATIONS] Required: ${Array.from(requiredAttributesSet).join(', ')}`);
      console.log(`[VARIATIONS] Non-modifiable: ${Array.from(nonModifiableAttributesSet).join(', ')}`);
    }

    // Additional known non-modifiable attributes
    const knownNonModifiable = ['SHIPMENT_PACKING', 'PRODUCT_FEATURES', 'PACKAGE_HEIGHT', 'PACKAGE_WIDTH', 'PACKAGE_LENGTH', 'PACKAGE_WEIGHT'];
    knownNonModifiable.forEach(id => nonModifiableAttributesSet.add(id));

    // Build base payload following ML's variations format
    const payload: any = {
      title: new_title,
      category_id: itemData.category_id,
      price: itemData.price,
      currency_id: itemData.currency_id,
      available_quantity: itemData.available_quantity,
      buying_mode: itemData.buying_mode || 'buy_it_now',
      condition: itemData.condition,
      listing_type_id: itemData.listing_type_id,
      sale_terms: itemData.sale_terms,
      pictures: itemData.pictures?.map((pic: any) => ({ id: pic.id })),
      video_id: itemData.video_id,
      variations: []
    };

    // Clean shipping field - remove logistic_type and other problematic fields
    if (itemData.shipping) {
      const cleanedShipping: any = {
        mode: itemData.shipping.mode,
        free_shipping: itemData.shipping.free_shipping,
        local_pick_up: itemData.shipping.local_pick_up,
        dimensions: itemData.shipping.dimensions
      };
      // Only add methods if they exist
      if (itemData.shipping.methods && itemData.shipping.methods.length > 0) {
        cleanedShipping.methods = itemData.shipping.methods;
      }
      payload.shipping = cleanedShipping;
    }

    // 2. Filter base attributes - exclude non-modifiable and variation-specific ones
    const variationSpecificIds = ['GTIN', 'EAN', 'SELLER_SKU', 'SIZE_GRID_ROW_ID'];
    // SALE_UNITS and SALE_FORMAT should ONLY be at base level, NEVER in variations
    const baseOnlyIds = ['SALE_UNITS', 'SALE_FORMAT'];
    
    const baseAttributes = itemData.attributes?.filter((attr: any) => {
      // Must have value
      if (!attr.value_name && !attr.value_id) return false;
      
      // Exclude variation-specific
      if (variationSpecificIds.includes(attr.id)) return false;
      
      // Exclude non-modifiable
      if (nonModifiableAttributesSet.has(attr.id)) {
        console.log(`[VARIATIONS] ⚠️ Skipping non-modifiable attribute: ${attr.id}`);
        return false;
      }
      
      return true;
    }) || [];

    console.log(`[VARIATIONS] Base attributes (${baseAttributes.length}): ${baseAttributes.map((a: any) => `${a.id}=${a.value_name || a.value_id}`).join(', ')}`);

    // 3. Build variations array
    for (const variation of itemData.variations) {
      const variationPayload: any = {
        attribute_combinations: variation.attribute_combinations?.map((combo: any) => ({
          id: combo.id,
          value_id: combo.value_id,
          value_name: combo.value_name
        })) || [],
        price: variation.price,
        available_quantity: variation.available_quantity,
        picture_ids: variation.picture_ids || [],
        attributes: []
      };

      // Add variation-specific attributes (EAN/GTIN, SELLER_SKU, SIZE_GRID_ROW_ID)
      // EXCLUDE base-only attributes like SALE_UNITS and SALE_FORMAT from variations
      const variationAttrs = variation.attributes?.filter((attr: any) => 
        variationSpecificIds.includes(attr.id) && 
        !baseOnlyIds.includes(attr.id) &&
        (attr.value_name || attr.value_id)
      ) || [];

      // Always generate a NEW GTIN/EAN-13 for each variation (GTIN is unique)
      const genGtin = (() => {
        const prefix = '789'; // Brazil prefix
        const time = Date.now().toString();
        const varDigits = String(variation.id || '').replace(/\D/g, '').slice(-3).padStart(3, '0');
        const base9 = (time.slice(-6) + varDigits).slice(0, 9);
        const first12 = prefix + base9;
        let sum = 0;
        for (let i = 0; i < 12; i++) {
          const d = parseInt(first12[i]);
          sum += (i % 2 === 0) ? d : d * 3;
        }
        const check = (10 - (sum % 10)) % 10;
        return first12 + check;
      })();

      // Ensure GTIN attribute is set to the generated value
      const existingGtinIndex = variationAttrs.findIndex((a: any) => a.id === 'GTIN' || a.id === 'EAN');
      if (existingGtinIndex >= 0) {
        variationAttrs[existingGtinIndex] = { id: 'GTIN', value_name: genGtin };
      } else {
        variationAttrs.push({ id: 'GTIN', value_name: genGtin });
      }

      // Get SELLER_SKU from original variation if not overridden
      const originalSku = variation.attributes?.find((a: any) => a.id === 'SELLER_SKU');
      const variationSku = variation_skus?.[variation.id] || custom_sku || originalSku?.value_name;
      if (variationSku) {
        const existingSkuIndex = variationAttrs.findIndex((a: any) => a.id === 'SELLER_SKU');
        if (existingSkuIndex >= 0) {
          variationAttrs[existingSkuIndex] = { id: 'SELLER_SKU', value_name: variationSku };
        } else {
          variationAttrs.push({ id: 'SELLER_SKU', value_name: variationSku });
        }
      }

      variationPayload.attributes = variationAttrs.map((attr: any) => ({
        id: attr.id,
        value_name: attr.value_name || attr.value_id
      }));

      console.log(`[VARIATIONS] Variation ${variation.id}: ${variationPayload.attribute_combinations.map((c: any) => `${c.id}=${c.value_name}`).join(', ')} | GTIN: ${variationPayload.attributes.find((a: any) => a.id === 'GTIN')?.value_name || 'none'} | SKU: ${variationPayload.attributes.find((a: any) => a.id === 'SELLER_SKU')?.value_name || 'none'}`);

      payload.variations.push(variationPayload);
    }

    // Add base attributes to payload root level
    payload.attributes = baseAttributes.map((attr: any) => ({
      id: attr.id,
      value_name: attr.value_name,
      value_id: attr.value_id
    })).filter((attr: any) => attr.value_name || attr.value_id);

    console.log(`[VARIATIONS] Final payload: ${payload.variations.length} variations, ${payload.attributes?.length || 0} base attributes`);

    // Create item with variations
    console.log('[VARIATIONS] Sending POST request to ML API...');
    const createResponse = await fetch(
      'https://api.mercadolibre.com/items',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      }
    );

    if (!createResponse.ok) {
      const errorData = await createResponse.json();
      console.error('[VARIATIONS] ML API error:', JSON.stringify(errorData, null, 2));
      throw new Error(`ML API error: ${JSON.stringify(errorData)}`);
    }

    const createdItem = await createResponse.json();
    console.log(`[VARIATIONS] ✅ Item with variations created successfully: ${createdItem.id}`);
    console.log(`[VARIATIONS] Permalink: ${createdItem.permalink}`);
    console.log(`[VARIATIONS] Created ${createdItem.variations?.length || 0} variations`);

    // Add description to new item (same logic as simple items)
    if (description) {
      console.log("[VARIATIONS] Adding description to new item...");
      const descAddResponse = await fetch(`https://api.mercadolibre.com/items/${createdItem.id}/description`, {
        method: "POST",
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ plain_text: description })
      });

      if (descAddResponse.ok) {
        console.log("[VARIATIONS] Description added successfully");
      } else {
        console.log("[VARIATIONS] Failed to add description, but item was created successfully");
      }
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        new_item_id: createdItem.id,
        permalink: createdItem.permalink,
        variations_count: createdItem.variations?.length || 0
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('[VARIATIONS] Error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, item_id, new_title, gtin, custom_sku, manual_attributes, long_tail, ignore_gtin, variation_skus } = await req.json();

    console.log(`User ${user.id} attempting to duplicate item ${item_id} for owner ${owner_id}`);

    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!owner_id || !item_id || !new_title) {
      throw new Error("owner_id, item_id, and new_title are required");
    }

    console.log(`Duplicating item ${item_id} with new title: ${new_title}`, manual_attributes ? 'with manual attributes' : '', long_tail ? `with long_tail: ${long_tail}` : '', custom_sku ? `with custom SKU: ${custom_sku}` : '', ignore_gtin ? 'IGNORING GTIN' : '');

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get access token from database
    const { data: tokenData, error: dbError } = await supabase
      .from("ml_tokens")
      .select("*")
      .eq("owner_id", owner_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (dbError || !tokenData) {
      console.error("Database error:", dbError);
      throw new Error("No authentication token found");
    }

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabase
      .rpc('decrypt_token', {
        encrypted_token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    if (decryptError || !decryptedAccessToken) {
      console.error('Token decryption failed:', decryptError);
      throw new Error('Failed to decrypt access token');
    }

    let accessToken = decryptedAccessToken;

    // Check if token is expired
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();
    
    if (expiresAt <= now) {
      console.log("Token expired, refreshing...");
      
      // Refresh token using ml-refresh-token function
      const { data: refreshData, error: refreshError } = await supabase.functions.invoke(
        "ml-refresh-token",
        { body: { owner_id } }
      );

      if (refreshError || !refreshData?.access_token) {
        console.error("Token refresh failed:", refreshError);
        throw new Error("Failed to refresh authentication token");
      }

      accessToken = refreshData.access_token;
      console.log("Token refreshed successfully");
    }

    // 0. Check account mode (catalog vs classic) via /users/me
    console.log("Checking account mode via /users/me...");
    const userMeResponse = await fetch("https://api.mercadolibre.com/users/me", {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    if (!userMeResponse.ok) {
      const errorText = await userMeResponse.text();
      console.error("Failed to fetch user info:", errorText);
      throw new Error(`Failed to fetch user info: ${userMeResponse.status} ${errorText}`);
    }

    const userData = await userMeResponse.json();
    const userTags = userData.tags || [];
    const isCatalogMode = userTags.includes("user_product_seller");
    
    console.log(`Account mode detected: ${isCatalogMode ? 'CATALOG (user_product_seller)' : 'CLASSIC (free mode)'}`);
    console.log(`User tags: ${userTags.join(', ')}`);

    // 1. Get item data
    console.log(`Fetching item data for ${item_id}...`);
    const itemResponse = await fetch(`https://api.mercadolibre.com/items/${item_id}`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    if (!itemResponse.ok) {
      const errorText = await itemResponse.text();
      console.error("Failed to fetch item:", errorText);
      throw new Error(`Failed to fetch item: ${itemResponse.status} ${errorText}`);
    }

    const itemData = await itemResponse.json();
    console.log("Item data fetched successfully");
    
    // Helper to generate GTIN-13 (EAN) with valid check digit
    const generateGTIN13 = (): string => {
      const prefix = '789'; // Brazil prefix
      const randomDigits = Math.floor(Math.random() * 1000000000).toString().padStart(9, '0');
      const first12 = prefix + randomDigits;
      
      // Calculate check digit using EAN-13 algorithm
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        const digit = parseInt(first12[i]);
        sum += (i % 2 === 0) ? digit : digit * 3;
      }
      const checkDigit = (10 - (sum % 10)) % 10;
      
      return first12 + checkDigit;
    };

    // Validate GTIN-13 format
    const validateGTIN13 = (gtin: string): boolean => {
      if (gtin.length !== 13 || !/^\d+$/.test(gtin)) return false;
      
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        const digit = parseInt(gtin[i]);
        sum += (i % 2 === 0) ? digit : digit * 3;
      }
      const checkDigit = (10 - (sum % 10)) % 10;
      return parseInt(gtin[12]) === checkDigit;
    };

    // Detect product type
    const detectProductType = (item: any): { 
      hasVariations: boolean; 
      variationCount: number; 
      variationTypes: string[] 
    } => {
      const hasVariations = !!(item.variations && item.variations.length > 0);
      
      if (!hasVariations) {
        return { hasVariations: false, variationCount: 0, variationTypes: [] };
      }
      
      const variationTypes = new Set<string>();
      item.variations.forEach((v: any) => {
        v.attribute_combinations?.forEach((attr: any) => {
          variationTypes.add(attr.id);
        });
      });
      
      return {
        hasVariations: true,
        variationCount: item.variations.length,
        variationTypes: Array.from(variationTypes)
      };
    };
    
    // Detect and log product type
    const productInfo = detectProductType(itemData);
    console.log(`📦 Produto ${productInfo.hasVariations ? `com ${productInfo.variationCount} variações` : 'simples'}`);
    if (productInfo.hasVariations) {
      const withSKU = itemData.variations.filter((v: any) => v.seller_custom_field).length;
      console.log(`   SKUs: ${withSKU}/${itemData.variations.length} variações`);
    }

    // ====== BRANCH LOGIC: VARIATION vs NO VARIATION ======
    if (productInfo.hasVariations) {
      console.log('🔀 Routing to VARIATION duplication flow');
      return await duplicateItemWithVariations(
        itemData,
        accessToken,
        new_title,
        gtin,
        custom_sku,
        owner_id,
        variation_skus
      );
    } else {
      console.log('🔀 Routing to SIMPLE duplication flow');
      // Continue with existing logic below for simple items
    }

    // 1.5. Get category required attributes with detailed info (with basic caching)
    console.log(`Fetching required attributes for category ${itemData.category_id}...`);

    let requiredAttributesMap: Map<string, any> = new Map();
    let allAttributesMap: Map<string, any> = new Map();

    let categoryData: any[] | null = null;
    const cachedCat = categoryAttributesCache.get(itemData.category_id);
    if (cachedCat && (Date.now() - cachedCat.timestamp) < CACHE_TTL_MS) {
      console.log('Using cached category attributes');
      categoryData = cachedCat.data;
    } else {
      const categoryResponse = await fetch(`https://api.mercadolibre.com/categories/${itemData.category_id}/attributes`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });
      if (categoryResponse.ok) {
        categoryData = await categoryResponse.json();
        categoryAttributesCache.set(itemData.category_id, { data: categoryData, timestamp: Date.now() });
      }
    }

    if (Array.isArray(categoryData)) {
      // Map ALL attributes for richer prompts on manual input
      categoryData.forEach((attr: any) => {
        allAttributesMap.set(attr.id, {
          name: attr.name,
          value_type: attr.value_type,
          values: attr.values || [],
          allows_custom_value: attr.tags?.allows_custom_value || false,
          tags: attr.tags || {}
        });
      });
      // Keep track of strictly required ones
      categoryData
        .filter((attr: any) => attr.tags?.required === true)
        .forEach((attr: any) => {
          requiredAttributesMap.set(attr.id, allAttributesMap.get(attr.id));
        });
      console.log(`Required attributes: ${Array.from(requiredAttributesMap.keys()).join(', ')}`);
    }

    // Fashion Size Grid mapping (if applicable)
    const normalize = (s: any) => (typeof s === 'string' || typeof s === 'number') ? s.toString().trim().toUpperCase() : '';
    let sizeGridMapping: Map<string, { grid_id: string; row_id: string }> = new Map();
    let sizeGridOptions: Array<{ id: string; name: string; grid_id: string }> = [];
    let detectedSizeGridId: string | null = null;
    
    // Check if GTIN is required for this category
    let gtinInfo: { required: boolean; formats: string[] } | null = null;
    const gtinAttr = Array.isArray(categoryData) ? categoryData.find((attr: any) => attr.id === 'GTIN') : null;
    if (gtinAttr) {
      gtinInfo = {
        required: gtinAttr.tags?.required === true,
        formats: gtinAttr.hint ? [gtinAttr.hint] : ['EAN-13 (13 dígitos)', 'UPC (12 dígitos)', 'GTIN-14 (14 dígitos)']
      };
      console.log(`GTIN info for category: required=${gtinInfo.required}, formats=${gtinInfo.formats.join(', ')}`);
    }

    // Check if item has variations with SIZE attribute
    const hasSizeVariations = itemData.variations?.some((v: any) => 
      v.attribute_combinations?.some((a: any) => a.id === 'SIZE')
    );

  if (hasSizeVariations) {
      console.log('Item has SIZE variations, fetching catalog charts...');
      try {
        // Extract SIZE_GRID_ID value from item attributes
        const sizeGridIdAttr = itemData.attributes?.find((a: any) => a.id === 'SIZE_GRID_ID');
        const sizeGridIdValue = sizeGridIdAttr?.value_name || sizeGridIdAttr?.value_id;
        
        console.log('SIZE_GRID_ID attribute found:', JSON.stringify(sizeGridIdAttr, null, 2));
        console.log('SIZE_GRID_ID value extracted:', sizeGridIdValue);
        
        if (!sizeGridIdValue) {
          console.error('⚠️ CRITICAL: No SIZE_GRID_ID found in item attributes. This will cause validation errors!');
          console.log('Available item attributes:', itemData.attributes?.map((a: any) => a.id).join(', '));
        } else {
          detectedSizeGridId = sizeGridIdValue;
          let chartsData: any | null = null;
          const cachedCharts = sizeGridCache.get(`charts_${sizeGridIdValue}`);

          if (cachedCharts && (Date.now() - cachedCharts.timestamp) < CACHE_TTL_MS) {
            console.log('Using cached catalog charts');
            chartsData = cachedCharts.data;
          } else {
            console.log(`Fetching catalog charts for SIZE_GRID_ID: ${sizeGridIdValue}`);
            const chartsResp = await fetch(`https://api.mercadolibre.com/catalog/charts/${sizeGridIdValue}`, {
              headers: { 'Authorization': `Bearer ${accessToken}` }
            });

            if (chartsResp.ok) {
              chartsData = await chartsResp.json();
              sizeGridCache.set(`charts_${sizeGridIdValue}`, { data: chartsData, timestamp: Date.now() });
              console.log('Catalog charts fetched successfully');
            } else {
              const errorText = await chartsResp.text();
              console.error(`Failed to fetch catalog charts: ${chartsResp.status} - ${errorText}`);
            }
          }

          if (chartsData) {
            // Normalize response: some categories return a single chart object, others an array
            const chartsArray = Array.isArray(chartsData) ? chartsData : [chartsData];
            console.log(`Processing ${chartsArray.length} chart(s) from API response`);

            // Find charts where the main attribute is SIZE or rows contain something that looks like SIZE
            const sizeCharts = chartsArray.filter((chart: any) => {
              const mainId = chart?.main_attribute_id?.toString?.().toUpperCase?.();
              const rowsHaveSize = chart?.rows?.some((r: any) =>
                r?.attributes?.some((a: any) => a?.id?.toString?.().toUpperCase?.() === 'SIZE' || a?.name?.toString?.().toUpperCase?.() === 'SIZE')
              );
              return mainId === 'SIZE' || rowsHaveSize;
            });

            console.log(`Found ${sizeCharts.length} SIZE-related chart(s)`);

            sizeCharts.forEach((chart: any) => {
              const chartId = String(chart.id || '');
              console.log(`Processing chart ID: ${chartId}`);

              if (!Array.isArray(chart.rows)) {
                console.log('Chart has no rows array, skipping');
                return;
              }

              chart.rows.forEach((row: any) => {
                const fullRowId = String(row.id || ''); // Format: "grid_id:row_id"
                // Try multiple ways to read the SIZE label from the row
                const sizeAttr = row.attributes?.find((a: any) => {
                  const aid = a?.id?.toString?.().toUpperCase?.();
                  const aname = a?.name?.toString?.().toUpperCase?.();
                  return aid === 'SIZE' || aname === 'SIZE' || (aid?.includes?.('SIZE'));
                });
                const sizeValue = (
                  sizeAttr?.value_name ||
                  sizeAttr?.values?.[0]?.name ||
                  row?.name ||
                  row?.label ||
                  row?.value_name ||
                  row?.value
                );

                if (sizeValue && fullRowId) {
                  const norm = normalize(sizeValue);

                  // fullRowId is already in format "grid_id:row_id"
                  const parts = fullRowId.split(':');
                  const gridId = parts[0] || chartId;
                  const rowId = parts[1] || fullRowId;

                  detectedSizeGridId = detectedSizeGridId || gridId;
                  sizeGridMapping.set(norm, { grid_id: gridId, row_id: rowId });
                  sizeGridOptions.push({ id: fullRowId, name: String(sizeValue), grid_id: gridId });

                  console.log(`✅ Mapped SIZE "${sizeValue}" (normalized: ${norm}) -> SIZE_GRID_ROW_ID: ${fullRowId}`);
                }
              });
            });

            console.log(`✅ Successfully mapped ${sizeGridMapping.size} sizes from catalog charts`);
          } else {
            console.error('⚠️ No charts data available or invalid format');
          }
        }
      } catch (e) {
        const msg = (e && typeof e === 'object' && 'message' in (e as any)) ? (e as any).message : String(e);
        console.error('❌ Catalog charts mapping failed:', msg);
      }
    } else {
      console.log('No SIZE variations detected, skipping catalog charts lookup');
    }

    // 2. Get item description
    console.log(`Fetching item description for ${item_id}...`);
    const descResponse = await fetch(`https://api.mercadolibre.com/items/${item_id}/description`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    let description = "";
    if (descResponse.ok) {
      const descData = await descResponse.json();
      description = descData.plain_text || descData.text || "";
      console.log("Description fetched successfully");
    } else {
      console.log("No description found or error fetching description");
    }

    // 3. Build payload for new item
    const payload: any = {
      category_id: itemData.category_id,
      price: itemData.price,
      currency_id: itemData.currency_id,
      available_quantity: itemData.available_quantity,
      buying_mode: itemData.buying_mode,
      listing_type_id: itemData.listing_type_id,
      condition: itemData.condition,
    };

    // Decide between title vs family_name based on account mode
    if (isCatalogMode) {
      // Catalog mode: use family_name, DO NOT send title
      payload.family_name = new_title;
      console.log(`📦 CATALOG MODE: Using family_name = "${new_title}"`);
    } else {
      // Classic mode: use title, DO NOT send family_name
      payload.title = new_title;
      console.log(`📝 CLASSIC MODE: Using title = "${new_title}"`);
    }

    // Copy other body-level fields if they exist in original item (excluding family_name which we handle above)
    const bodyLevelFields = ['subfamily_name', 'sale_price', 'health_sale_price'];
    bodyLevelFields.forEach(field => {
      if (itemData[field] !== undefined && itemData[field] !== null && itemData[field] !== '') {
        payload[field] = itemData[field];
        console.log(`Copied body-level field ${field}: ${itemData[field]}`);
      }
    });

    // Apply manual body-level fields from manual_attributes (excluding family_name)
    if (manual_attributes && typeof manual_attributes === 'object') {
      bodyLevelFields.forEach(field => {
        if (manual_attributes[field]) {
          payload[field] = manual_attributes[field];
          console.log(`Applied manual body-level field ${field}: ${manual_attributes[field]}`);
        }
      });
    }

    // Add pictures
    if (itemData.pictures && itemData.pictures.length > 0) {
      payload.pictures = itemData.pictures.map((pic: any) => ({
        source: pic.secure_url || pic.url
      }));
    }

    // Detect if item has variations
    const hasVariations = itemData.variations && itemData.variations.length > 0;

    // Fetch category attributes for classification
    console.log(`\n🔍 Buscando definições de atributos da categoria ${itemData.category_id}...`);
    let attrDefsMap = new Map<string, any>();
    
    if (Array.isArray(categoryData)) {
      categoryData.forEach((attr: any) => {
        attrDefsMap.set(attr.id, attr);
      });
      console.log(`✅ ${attrDefsMap.size} atributos carregados`);
    }

    // Add attributes - classify and filter correctly
    if (itemData.attributes && itemData.attributes.length > 0) {
      console.log(`\n🔄 Classificando atributos...`);
      
      // Classificar e filtrar atributos
      const classifiedAttrs = itemData.attributes.map((attr: any) => {
        const attrDef = attrDefsMap.get(attr.id);
        const isRequired = requiredAttributesMap.has(attr.id);
        const classification = classifyAttribute(attr.id, attrDef, hasVariations, isRequired);
        return { ...attr, classification };
      });

      // Manter apenas GLOBAL no nível attributes (remover VARIATION_* e FORBIDDEN)
      const filtered = classifiedAttrs
        .filter((attr: any) => {
          if (attr.classification === 'FORBIDDEN') return false;
          if (hasVariations && (attr.classification === 'VARIATION_COMBINATION' || attr.classification === 'VARIATION_SPECIFIC')) return false;
          if (!attr.value_name && !attr.value_id) return false;
          
          return true;
        })
        .map((attr: any) => {
          const result: any = { id: attr.id };
          
          // Preserve both value_id and value_name
          if (attr.value_id) result.value_id = attr.value_id;
          if (attr.value_name) result.value_name = attr.value_name;
          
          console.log(`✅ Atributo global: ${attr.id} = ${attr.value_name || attr.value_id}`);
          return result;
        });

      // Apply manual attributes if provided
      if (manual_attributes && typeof manual_attributes === 'object') {
        for (const [attrId, attrValue] of Object.entries(manual_attributes)) {
          // Skip body-level fields and family_id
          const bodyLevelFields = ['subfamily_name', 'sale_price', 'health_sale_price'];
          if (bodyLevelFields.includes(attrId) || attrId === 'family_id') continue;
          
          if (attrValue && typeof attrValue === 'string') {
            // Remove existing if present
            const existingIndex = filtered.findIndex((a: any) => a.id === attrId);
            if (existingIndex >= 0) {
              filtered.splice(existingIndex, 1);
            }
            // Add manual value
            if (attrId === 'SIZE_GRID_ROW_ID') {
              filtered.push({ id: attrId, value_id: attrValue });
              console.log(`Applied manual attribute ${attrId} with value_id: ${attrValue}`);
            } else {
              // Check if we have the attribute definition to get value_id
              const attrDef = allAttributesMap.get(attrId);
              const matchingValue = attrDef?.values?.find((v: any) => v.name === attrValue);
              if (matchingValue?.id) {
                filtered.push({ id: attrId, value_id: matchingValue.id, value_name: attrValue });
                console.log(`Applied manual attribute ${attrId} with value_id=${matchingValue.id} and value_name: ${attrValue}`);
              } else {
                filtered.push({ id: attrId, value_name: attrValue });
                console.log(`Applied manual attribute ${attrId} with value_name: ${attrValue}`);
              }
            }
          }
        }
      }

      // ========== GTIN (EAN-13) handling at GLOBAL level ==========
      const hasGtin = filtered.some((a: any) => a.id === 'GTIN');
      if (!ignore_gtin) {
        if (!hasGtin) {
          const autoGtin = generateGTIN13();
          filtered.push({ id: 'GTIN', value_name: autoGtin });
          console.log(`Injected auto-generated GTIN at global level: ${autoGtin}`);
        } else {
          console.log('GTIN already present at global level');
        }
        payload.attributes = filtered;
      } else {
        // Remove GTIN if ignore flag is set
        const nonGtinFiltered = filtered.filter((a: any) => a.id !== 'GTIN');
        if (nonGtinFiltered.length < filtered.length) {
          console.log('Removed GTIN due to ignore_gtin flag');
        }
        payload.attributes = nonGtinFiltered;
      }
      
      // ========== GARANTIR ATRIBUTOS ESSENCIAIS E OBRIGATÓRIOS ==========
      console.log(`\n🔍 Verificando atributos essenciais e obrigatórios...`);
      
      const essentialAttrs = ['BRAND', 'MODEL', 'LINE'];
      const existingAttrIds = new Set((payload.attributes || []).map((a: any) => a.id));
      let reinsertedCount = 0;
      
      // Check essentials
      for (const essentialId of essentialAttrs) {
        if (!existingAttrIds.has(essentialId)) {
          // Try to get from original item
          const originalAttr = itemData.attributes?.find((a: any) => a.id === essentialId);
          if (originalAttr && (originalAttr.value_name || originalAttr.value_id)) {
            const attrToAdd: any = { id: essentialId };
            if (originalAttr.value_id) attrToAdd.value_id = originalAttr.value_id;
            if (originalAttr.value_name) attrToAdd.value_name = originalAttr.value_name;
            payload.attributes.push(attrToAdd);
            console.log(`  ✅ Reposto atributo ESSENCIAL: ${essentialId} = ${originalAttr.value_name || originalAttr.value_id}`);
            reinsertedCount++;
          }
        }
      }
      
      // Check required from category
      for (const [reqId, reqDef] of requiredAttributesMap.entries()) {
        if (!existingAttrIds.has(reqId) && !essentialAttrs.includes(reqId)) {
          // Try to get from original item
          const originalAttr = itemData.attributes?.find((a: any) => a.id === reqId);
          if (originalAttr && (originalAttr.value_name || originalAttr.value_id)) {
            const attrToAdd: any = { id: reqId };
            if (originalAttr.value_id) attrToAdd.value_id = originalAttr.value_id;
            if (originalAttr.value_name) attrToAdd.value_name = originalAttr.value_name;
            payload.attributes.push(attrToAdd);
            console.log(`  ✅ Reposto atributo OBRIGATÓRIO: ${reqId} = ${originalAttr.value_name || originalAttr.value_id}`);
            reinsertedCount++;
          } else if (hasVariations && itemData.variations && itemData.variations.length > 0) {
            // Check if it's in all variations
            const firstVar = itemData.variations[0];
            const varAttr = firstVar.attribute_combinations?.find((a: any) => a.id === reqId) ||
                           firstVar.attributes?.find((a: any) => a.id === reqId);
            
            if (varAttr && (varAttr.value_name || varAttr.value_id)) {
              const attrToAdd: any = { id: reqId };
              if (varAttr.value_id) attrToAdd.value_id = varAttr.value_id;
              if (varAttr.value_name) attrToAdd.value_name = varAttr.value_name;
              payload.attributes.push(attrToAdd);
              console.log(`  ✅ Reposto atributo OBRIGATÓRIO da variação: ${reqId} = ${varAttr.value_name || varAttr.value_id}`);
              reinsertedCount++;
            }
          }
        }
      }
      
      if (reinsertedCount > 0) {
        console.log(`✅ Total de ${reinsertedCount} atributos essenciais/obrigatórios repostos`);
      } else {
        console.log(`✓ Todos os atributos essenciais/obrigatórios já presentes`);
      }
      
      if (!ignore_gtin) {
        console.log(`\n📊 Resumo de atributos globais: ${payload.attributes.length} (original: ${itemData.attributes.length})`);
      } else {
        console.log(`\n📊 Resumo de atributos globais: ${payload.attributes.length} (GTIN removed)`);
      }
      
      // Apply long_tail to MODEL or LINE (priority MODEL > LINE)
      if (long_tail && typeof long_tail === 'string' && long_tail.trim().length > 0) {
        console.log(`\n🏷️  Aplicando long_tail: ${long_tail}`);
        
        // First try MODEL
        const modelIndex = payload.attributes.findIndex((a: any) => a.id === 'MODEL');
        if (modelIndex >= 0) {
          payload.attributes[modelIndex].value_name = long_tail.trim();
          console.log(`✅ Long_tail aplicado em MODEL: ${long_tail}`);
        } else {
          // If MODEL not found, try LINE
          const lineIndex = payload.attributes.findIndex((a: any) => a.id === 'LINE');
          if (lineIndex >= 0) {
            payload.attributes[lineIndex].value_name = long_tail.trim();
            console.log(`✅ Long_tail aplicado em LINE: ${long_tail}`);
          } else {
            console.log(`⚠️  Nem MODEL nem LINE encontrados, long_tail não aplicado`);
          }
        }
      }

      // Special handling for catalog mode with variations
      if (isCatalogMode && hasVariations) {
        console.warn('\n⚠️  MODO CATÁLOGO COM VARIAÇÕES - Aplicando restrições adicionais');
        
        // Keep only safe attributes for catalog mode
        const catalogSafeAttrs = ['BRAND', 'LINE', 'MATERIAL', 'EXTERIOR_MATERIALS', 'INTERIOR_MATERIALS', 
                                    'ITEM_CONDITION', 'SALE_FORMAT', 'UNITS_PER_PACK', 'PRODUCT_FEATURES',
                                    'IS_WATERPROOF', 'WITH_LID', 'WITH_INTEGRAL_GLASS_LID', 'CELLPHONE_COVER_TYPE',
                                    'COMPATIBLE_CELLPHONE'];
        const beforeCount = payload.attributes.length;
        payload.attributes = payload.attributes.filter((attr: any) => 
          catalogSafeAttrs.includes(attr.id)
        );
        
        if (beforeCount > payload.attributes.length) {
          console.log(`✓ Removidos ${beforeCount - payload.attributes.length} atributos não-seguros para catálogo`);
          console.log(`✓ Mantidos ${payload.attributes.length} atributos seguros: ${payload.attributes.map((a: any) => a.id).join(', ')}`);
        }
      }
    }

    // Add variations if the item has them
    if (itemData.variations && itemData.variations.length > 0) {
      console.log(`\n🔄 Processando ${itemData.variations.length} variações...`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      
      payload.variations = itemData.variations.map((variation: any, varIndex: number) => {
        console.log(`\n📦 Variação ${varIndex + 1}/${itemData.variations.length}:`);
        
        // Validate required fields
        if (!variation.price) {
          console.error(`  ❌ ERRO: Variação ${varIndex + 1} não tem preço definido!`);
          throw new Error(`Variation ${varIndex + 1} is missing price`);
        }
        if (variation.available_quantity === undefined) {
          console.error(`  ❌ ERRO: Variação ${varIndex + 1} não tem quantidade definida!`);
          throw new Error(`Variation ${varIndex + 1} is missing available_quantity`);
        }
        
        const varPayload: any = {
          price: variation.price,
          available_quantity: variation.available_quantity,
          attribute_combinations: [],
          attributes: []
        };

        console.log(`  💰 Preço: ${variation.price}`);
        console.log(`  📊 Quantidade: ${variation.available_quantity}`);

        // Copy attribute_combinations - VALIDATE allow_variations
        if (variation.attribute_combinations && variation.attribute_combinations.length > 0) {
          console.log(`  🔗 Attribute Combinations (${variation.attribute_combinations.length}):`);
          
          varPayload.attribute_combinations = variation.attribute_combinations
            .map((attr: any) => {
              const attrDef = attrDefsMap.get(attr.id);
              
              // Validar se realmente pode ser de variação
              if (!attrDef?.tags?.allow_variations) {
                console.warn(`  ⚠️  ${attr.id} não tem allow_variations, removendo de combinations`);
                return null;
              }
              
              const combo: any = { id: attr.id };
              if (attr.value_id) combo.value_id = attr.value_id;
              if (attr.value_name) combo.value_name = attr.value_name;
              console.log(`     ✓ ${attr.id} = ${attr.value_name || attr.value_id}`);
              return combo;
            })
            .filter(Boolean); // Remove nulls
          
          // Validate that we have at least one combination
          if (varPayload.attribute_combinations.length === 0) {
            console.error(`  ❌ ERRO: Variação ${varIndex + 1} não tem attribute_combinations válidos após filtragem!`);
            throw new Error(`Variation ${varIndex + 1} has no valid attribute_combinations`);
          }
        } else {
          console.error(`  ❌ ERRO: Variação ${varIndex + 1} não tem attribute_combinations!`);
          throw new Error(`Variation ${varIndex + 1} is missing attribute_combinations`);
        }

        // Copy ONLY specific variation attributes (GTIN, SELLER_SKU, SIZE_GRID_ROW_ID)
        const allowedVariationAttrs = ['GTIN', 'SELLER_SKU', 'SIZE_GRID_ROW_ID'];
        console.log(`  📝 Attributes específicos:`);
        
        if (variation.attributes && variation.attributes.length > 0) {
          varPayload.attributes = variation.attributes
            .filter((attr: any) => {
              if (!allowedVariationAttrs.includes(attr.id)) {
                console.log(`     🚫 Removido ${attr.id} (não é atributo específico de variação)`);
                return false;
              }
              return true;
            })
            .map((attr: any) => {
              const result: any = { id: attr.id };
              if (attr.value_id) result.value_id = attr.value_id;
              if (attr.value_name) result.value_name = attr.value_name;
              
              // Fallback for SIZE_GRID_ROW_ID
              if (attr.id === 'SIZE_GRID_ROW_ID' && !result.value_name && !result.value_id) {
                result.value_name = attr.value_name || attr.value_id;
              }
              
              console.log(`     ✓ ${attr.id} = ${attr.value_name || attr.value_id}`);
              return result;
            });
        } else {
          varPayload.attributes = [];
        }
        
        // Generate automatic GTIN for each variation
        if (!ignore_gtin) {
          const hasGtinInVariation = (varPayload.attributes || []).some((a: any) => a.id === 'GTIN');
          
          if (!hasGtinInVariation) {
            const variationGtin = generateGTIN13();
            
            // Validate the generated GTIN
            if (!validateGTIN13(variationGtin)) {
              console.error(`  ❌ ERRO: GTIN gerado inválido: ${variationGtin}`);
              throw new Error(`Failed to generate valid GTIN for variation ${varIndex + 1}`);
            }
            
            varPayload.attributes = varPayload.attributes || [];
            varPayload.attributes.push({
              id: 'GTIN',
              value_name: variationGtin
            });
            console.log(`  ✅ GTIN gerado e validado: ${variationGtin}`);
          } else {
            const existingGtin = varPayload.attributes.find((a: any) => a.id === 'GTIN');
            console.log(`  ℹ️  GTIN já existe: ${existingGtin?.value_name || existingGtin?.value_id}`);
            
            // Validate existing GTIN
            const gtinValue = existingGtin?.value_name || existingGtin?.value_id;
            if (gtinValue && !validateGTIN13(gtinValue)) {
              console.warn(`  ⚠️  AVISO: GTIN existente pode ser inválido: ${gtinValue}`);
            }
          }
        } else {
          // Remove GTIN from variation if ignore flag is set
          const beforeCount = varPayload.attributes.length;
          varPayload.attributes = (varPayload.attributes || []).filter((a: any) => a.id !== 'GTIN');
          if (beforeCount > varPayload.attributes.length) {
            console.log(`  🚫 GTIN removido (ignore_gtin=true)`);
          }
        }

        // Ensure SIZE_GRID_ROW_ID exists for SIZE variations
        const sizeCombo = variation.attribute_combinations?.find((a: any) => a.id === 'SIZE');
        if (sizeCombo) {
          console.log(`  📏 Variação tem SIZE: ${sizeCombo.value_name || sizeCombo.value_id}`);
          
          const hasSizeGridRowId = (varPayload.attributes || []).some((a: any) => a.id === 'SIZE_GRID_ROW_ID');
          if (!hasSizeGridRowId) {
            console.log(`  🔍 SIZE_GRID_ROW_ID não encontrado, tentando mapear...`);
            const sizeLabelNorm = normalize(sizeCombo.value_name || sizeCombo.value_id);
            console.log(`     Size normalizado: "${sizeLabelNorm}"`);
            
            const mapped = sizeGridMapping.get(sizeLabelNorm);
            
            if (mapped) {
              const rowIdValue = `${mapped.grid_id}:${mapped.row_id}`;
              varPayload.attributes = varPayload.attributes || [];
              varPayload.attributes.push({ id: 'SIZE_GRID_ROW_ID', value_name: rowIdValue });
              console.log(`  ✅ SIZE_GRID_ROW_ID mapeado: ${rowIdValue}`);
            } else if (detectedSizeGridId && (sizeCombo.value_name || sizeCombo.value_id)) {
              console.log(`     Tentando buscar em sizeGridOptions com grid_id: ${detectedSizeGridId}`);
              const opt = sizeGridOptions.find(o => normalize(o.name) === sizeLabelNorm && o.grid_id === detectedSizeGridId);
              if (opt) {
                varPayload.attributes = varPayload.attributes || [];
                varPayload.attributes.push({ id: 'SIZE_GRID_ROW_ID', value_name: opt.id });
                console.log(`  ✅ SIZE_GRID_ROW_ID encontrado em options: ${opt.id}`);
              } else {
                console.error(`  ❌ ERRO CRÍTICO: SIZE_GRID_ROW_ID não encontrado para SIZE="${sizeCombo.value_name || sizeCombo.value_id}"`);
                console.log(`     Mapeamento disponível (${sizeGridMapping.size} itens):`, Array.from(sizeGridMapping.keys()).join(', '));
              }
            } else {
              console.error(`  ❌ ERRO CRÍTICO: Não foi possível mapear SIZE_GRID_ROW_ID (detectedSizeGridId=${detectedSizeGridId})`);
            }
          } else {
            const existingSizeGridRowId = varPayload.attributes.find((a: any) => a.id === 'SIZE_GRID_ROW_ID');
            console.log(`  ✅ SIZE_GRID_ROW_ID já existe: ${existingSizeGridRowId?.value_name || existingSizeGridRowId?.value_id}`);
          }
        }

        // Copy pictures
        if (variation.picture_ids && variation.picture_ids.length > 0) {
          console.log(`  🖼️  Picture IDs (${variation.picture_ids.length}): ${variation.picture_ids.join(', ')}`);
          varPayload.picture_ids = [...variation.picture_ids];
        } else {
          console.log(`  ℹ️  Sem picture_ids específicas`);
        }

        // Copy or use custom SKU (seller_custom_field) - CRÍTICO!
        if (custom_sku && typeof custom_sku === 'string' && custom_sku.trim().length > 0) {
          varPayload.seller_custom_field = custom_sku.trim();
          console.log(`  ✅ SKU customizado aplicado: ${custom_sku.trim()}`);
        } else if (variation.seller_custom_field) {
          varPayload.seller_custom_field = variation.seller_custom_field;
          console.log(`  ✅ SKU copiado do original: ${variation.seller_custom_field}`);
        } else {
          console.log(`  ⚠️  AVISO: Nenhum SKU disponível (nem custom_sku nem seller_custom_field original)`);
        }

        // Log final variation payload
        console.log(`  ✅ Variação ${varIndex + 1} processada:`);
        console.log(`     - ${varPayload.attribute_combinations.length} attribute_combinations`);
        console.log(`     - ${varPayload.attributes.length} attributes`);
        console.log(`     - ${varPayload.picture_ids?.length || 0} picture_ids`);
        console.log(`     - SKU: ${varPayload.seller_custom_field || 'Não definido'}`);

        return varPayload;
      });
      
      console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log(`✅ TOTAL: ${payload.variations.length} variações configuradas`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    }

    // Add shipping
    if (itemData.shipping) {
      payload.shipping = {
        mode: itemData.shipping.mode,
        free_shipping: itemData.shipping.free_shipping,
        local_pick_up: itemData.shipping.local_pick_up
      };
    }

    // Add sale_terms
    if (itemData.sale_terms && itemData.sale_terms.length > 0) {
      payload.sale_terms = itemData.sale_terms.map((term: any) => ({
        id: term.id,
        value_name: term.value_name
      }));
    }

    // Add warranty
    if (itemData.warranty) {
      payload.warranty = itemData.warranty;
    }

    // Use custom SKU if provided, otherwise copy from original
    if (custom_sku && typeof custom_sku === 'string' && custom_sku.trim().length > 0) {
      payload.seller_custom_field = custom_sku.trim();
      console.log(`✅ SKU customizado aplicado ao item base: ${custom_sku.trim()}`);
    } else if (itemData.seller_custom_field) {
      payload.seller_custom_field = itemData.seller_custom_field;
      console.log(`✅ SKU copiado do item original: ${itemData.seller_custom_field}`);
    }

    // ========== AUTO-CORRECTION LOOP WITH VALIDATION ==========
    console.log("🔄 Starting validation...");
    console.log(`⏱️  Processing ${payload.variations?.length || 0} variations - this may take a moment...`);
    
    // Log final payload before validation - with variations details
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📦 PAYLOAD FINAL PARA VALIDAÇÃO MERCADO LIVRE:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`Título/Nome: ${payload.title || payload.family_name}`);
    console.log(`Categoria: ${payload.category_id}`);
    console.log(`Preço base: ${payload.price}`);
    console.log(`Quantidade base: ${payload.available_quantity}`);
    console.log(`Atributos: ${payload.attributes?.length || 0}`);
    console.log(`Variações: ${payload.variations?.length || 0}`);
    
    if (payload.variations && payload.variations.length > 0) {
      console.log('\n🔍 Resumo das Variações:');
      payload.variations.forEach((v: any, idx: number) => {
        console.log(`  Variação ${idx + 1}:`);
        console.log(`    - Combinations: ${v.attribute_combinations?.map((a: any) => `${a.id}=${a.value_name || a.value_id}`).join(', ')}`);
        console.log(`    - Attributes: ${v.attributes?.map((a: any) => a.id).join(', ')}`);
        console.log(`    - Price: ${v.price}, Quantity: ${v.available_quantity}`);
        console.log(`    - SKU: ${v.seller_custom_field || '❌ NÃO DEFINIDO'}`);
        console.log(`    - Pictures: ${v.picture_ids?.length || 0}`);
      });
    }
    
    // Reduce JSON logging to avoid timeouts with many variations
    console.log('\n📄 Payload summary logged above. Skipping full JSON to optimize performance.');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    
    const MAX_ITERATIONS = 2; // Reduced from 3 to avoid timeouts
    let validationSuccess = false;
    let finalMissingAttributes: any[] = [];
    let lastValidationErrors: any[] = [];
    let gtinErrorDetected = false;
    
    for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
      console.log(`\n📍 Validation attempt ${iteration}/${MAX_ITERATIONS}`);
      if (iteration === 1) {
        console.log("Base attributes:", (payload.attributes || []).map((a: any) => a.id).join(', '));
      }
      
      // Validate payload
      const validateResponse = await fetch("https://api.mercadolibre.com/items/validate", {
        method: "POST",
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (validateResponse.ok) {
        console.log(`✅ Validation successful on iteration ${iteration}`);
        validationSuccess = true;
        break;
      }

      const validationError = await validateResponse.json();
      console.log(`⚠️ Validation failed on attempt ${iteration}`);
      console.log(`Error: ${validationError.message || 'Unknown error'}`);
      
      // Check for variation-specific errors
      const variationErrors = validationError.cause?.filter((c: any) => 
        c.path?.includes('variation') || c.path?.includes('variations')
      ) || [];
      
      if (variationErrors.length > 0) {
        console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.error('⚠️ ERROS ESPECÍFICOS EM VARIAÇÕES:');
        console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        
        variationErrors.forEach((err: any) => {
          const varMatch = err.path?.match(/variations\[(\d+)\]/);
          const varIndex = varMatch ? parseInt(varMatch[1]) : -1;
          
          console.error(`\n❌ Variação ${varIndex >= 0 ? varIndex + 1 : 'desconhecida'}:`);
          console.error(`   📍 Path: ${err.path}`);
          console.error(`   🔢 Code: ${err.code}`);
          console.error(`   💬 Message: ${err.message}`);
          
          // Log detalhado dos dados da variação problemática
          if (varIndex >= 0 && payload.variations && payload.variations[varIndex]) {
            const problematicVar = payload.variations[varIndex];
            console.error(`\n   📦 DADOS DA VARIAÇÃO PROBLEMÁTICA:`);
            console.error(`   ┌─ Combinations (${problematicVar.attribute_combinations?.length || 0}):`);
            problematicVar.attribute_combinations?.forEach((c: any) => {
              console.error(`   │  • ${c.id}: ${c.value_name || c.value_id}`);
            });
            console.error(`   ├─ Attributes (${problematicVar.attributes?.length || 0}):`);
            problematicVar.attributes?.forEach((a: any) => {
              console.error(`   │  • ${a.id}: ${a.value_name || a.value_id}`);
            });
            console.error(`   ├─ Price: R$ ${problematicVar.price}`);
            console.error(`   ├─ Quantity: ${problematicVar.available_quantity}`);
            console.error(`   ├─ SKU: ${problematicVar.seller_custom_field || 'não definido'}`);
            console.error(`   └─ Pictures: ${problematicVar.picture_ids?.length || 0} imagens`);
          }
        });
        console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
      }
      
      // Extract ERROR type causes
      const errors = validationError.cause?.filter((c: any) => c.type === 'error') || [];
      lastValidationErrors = errors;
      
      if (errors.length === 0) {
        console.log("No errors found (only warnings), considering validation successful");
        validationSuccess = true;
        break;
      }

      // Try to auto-correct errors
      let correctionsMade = false;
      const missingAttrsThisIteration: any[] = [];

      for (const err of errors) {
        console.log(`  Processing error: ${err.code} - ${err.message}`);
        
        // Check for GTIN format errors (including in variations) - DO NOT auto-remove, return error
        if (err.code === 'item.attribute.product_identifier.invalid_format' || 
            err.path?.includes('variation') && err.message?.toLowerCase().includes('gtin') ||
            err.message?.toLowerCase().includes('gtin') ||
            err.message.includes('product_identifier')) {
          console.log(`    Detected GTIN invalid format error - returning to front for manual resolution`);
          gtinErrorDetected = true;
          
          // Extract variation index if present in error
          let variationIndex = -1;
          const variationMatch = err.path?.match(/variations\[(\d+)\]/);
          if (variationMatch) {
            variationIndex = parseInt(variationMatch[1]);
          }
          
          // Find GTIN values in payload
          const mainGtin = payload.attributes?.find((a: any) => a.id === 'GTIN');
          const variationGtins: string[] = [];
          
          if (payload.variations && payload.variations.length > 0) {
            payload.variations.forEach((variation: any, idx: number) => {
              const varGtin = variation.attributes?.find((a: any) => a.id === 'GTIN');
              if (varGtin) {
                variationGtins.push(`Variação ${idx + 1}: ${varGtin.value_name || varGtin.value_id}`);
              }
            });
          }
          
          const gtinInfo = mainGtin ? `Principal: ${mainGtin.value_name || mainGtin.value_id}` : '';
          const allGtins = [gtinInfo, ...variationGtins].filter(Boolean).join(', ');
          
          // Return detailed error to front
          return new Response(
            JSON.stringify({
              error: 'INVALID_GTIN_FORMAT',
              message: `O GTIN (código de barras) está em formato inválido. O Mercado Livre requer GTIN-13 (EAN) válido com dígito verificador correto. GTINs encontrados: ${allGtins || 'Nenhum'}. ${variationIndex >= 0 ? `Erro na variação ${variationIndex + 1}. ` : ''}Por favor, corrija os GTINs no produto original ou use a opção "Ignorar GTIN" na duplicação.`,
              details: {
                main_gtin: mainGtin?.value_name || mainGtin?.value_id || null,
                variation_gtins: variationGtins,
                variation_with_error: variationIndex >= 0 ? variationIndex + 1 : null,
                ml_error: err.message,
                solution: 'Use GTINs válidos (GTIN-13/EAN com dígito verificador) ou marque a opção "Ignorar GTIN" ao duplicar'
              }
            }),
            {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          );
        }
        
        // Handle picture limit errors - DO NOT auto-remove, return error to front
        if (err.code === 'item.pictures.max') {
          console.log(`    Detected picture limit error - returning to front for manual resolution`);
          
          // Extract max pictures allowed from error message
          const maxMatch = err.message.match(/(\d+)\s+pictures/i);
          const maxAllowed = maxMatch ? parseInt(maxMatch[1]) : 'desconhecido';
          
          // Calculate current picture usage
          let totalPictureReferences = payload.pictures ? payload.pictures.length : 0;
          const allVariationPictureIds = new Set<string>();
          
          if (payload.variations && payload.variations.length > 0) {
            payload.variations.forEach((variation: any) => {
              if (variation.picture_ids && variation.picture_ids.length > 0) {
                variation.picture_ids.forEach((id: string) => allVariationPictureIds.add(id));
              }
            });
          }
          
          const variationPictureCount = allVariationPictureIds.size;
          totalPictureReferences = (payload.pictures?.length || 0) + variationPictureCount;
          
          console.log(`    Total pictures: ${totalPictureReferences}, Max allowed: ${maxAllowed}`);
          console.log(`    Main pictures: ${payload.pictures?.length || 0}`);
          console.log(`    Variation picture references: ${variationPictureCount}`);
          
          // Return detailed error to front
          return new Response(
            JSON.stringify({
              error: 'PICTURE_LIMIT_EXCEEDED',
              message: `Este produto excede o limite de imagens permitido pelo Mercado Livre. Limite: ${maxAllowed} imagens, Atual: ${totalPictureReferences} imagens (${payload.pictures?.length || 0} principais + ${variationPictureCount} em variações). Por favor, reduza o número de imagens no produto original antes de duplicar.`,
              details: {
                max_allowed: maxAllowed,
                current_total: totalPictureReferences,
                main_pictures: payload.pictures?.length || 0,
                variation_picture_ids: variationPictureCount,
                ml_error: err.message
              }
            }),
            {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          );
        }
        
        // Extract attribute ID(s) from error message - handle multiple attributes
        let attrIds: string[] = [];
        
        // Pattern 1: Multiple attributes in brackets: [MODEL, BRAND]
        const multiAttrMatch = err.message.match(/\[([A-Z_,\s]+)\]/);
        if (multiAttrMatch) {
          const attrStr = multiAttrMatch[1];
          attrIds = attrStr.includes(',') 
            ? attrStr.split(',').map((id: string) => id.trim()).filter((id: string) => id.length > 0)
            : [attrStr.trim()];
        } else {
          // Pattern 2: Single attribute
          const singleMatch = err.message.match(/attribute: ([A-Z_]+)/) || err.message.match(/\[([A-Z_]+)\]/);
          if (singleMatch) attrIds = [singleMatch[1]];
        }
        
        if (attrIds.length === 0) continue;

        // Process each attribute ID
        for (const attrId of attrIds) {
          
          console.log(`  Processing ${attrId}...`);
          
          // Check if conditional and not active
          if (err.code === 'item.attribute.missing_conditional_required' && !isConditionalActive(attrId, payload)) {
            continue;
          }
          
          // Skip if already exists
          if (payload.attributes?.find((a: any) => a.id === attrId)) continue;
          
          const attrDef = allAttributesMap.get(attrId);
          const originalAttr = itemData.attributes?.find((a: any) => a.id === attrId);
          
          // Try auto-injection
          let injected = false;
          
          // 1. From original item
          if (originalAttr && (originalAttr.value_name || originalAttr.value_id)) {
            payload.attributes = payload.attributes || [];
            const attrToAdd: any = { id: attrId };
            if (originalAttr.value_id) attrToAdd.value_id = originalAttr.value_id;
            if (originalAttr.value_name) attrToAdd.value_name = originalAttr.value_name;
            payload.attributes.push(attrToAdd);
            console.log(`    ✅ Auto-injected ${attrId}`);
            correctionsMade = true;
            injected = true;
          }
          
          // 2. Single allowed value
          if (!injected && attrDef?.values?.length === 1) {
            const val = attrDef.values[0];
            payload.attributes = payload.attributes || [];
            const newAttr: any = { id: attrId };
            if (val.id) newAttr.value_id = val.id;
            if (val.name) newAttr.value_name = val.name;
            payload.attributes.push(newAttr);
            correctionsMade = true;
            injected = true;
          }
          
          // 3. Default value
          if (!injected && attrDef?.tags?.default_value) {
            payload.attributes = payload.attributes || [];
            payload.attributes.push({ id: attrId, value_name: attrDef.tags.default_value });
            correctionsMade = true;
            injected = true;
          }
          
          // 4. Boolean default
          if (!injected && attrDef?.value_type === 'boolean') {
            payload.attributes = payload.attributes || [];
            payload.attributes.push({ id: attrId, value_name: 'false' });
            correctionsMade = true;
            injected = true;
          }
          
          if (!injected) {
            missingAttrsThisIteration.push({
              id: attrId,
              name: attrDef?.name || attrId,
              value_type: attrDef?.value_type || 'string',
              values: attrDef?.values || [],
              allows_custom_value: attrDef?.allows_custom_value || false,
              error_message: err.message
            });
          }
        } // End for each attrId
      }

      // Check for body-level errors
      for (const err of errors) {
        const bodyLevelMatch = err.message.toLowerCase().match(/(family_name|subfamily_name|sale_price|health_sale_price)/);
        if (bodyLevelMatch) {
          const fieldName = bodyLevelMatch[1];
          console.log(`  Found body-level field error: ${fieldName}`);
          
          if (!payload[fieldName]) {
            console.log(`    ${fieldName} not in payload, adding to missing list`);
            missingAttrsThisIteration.push({
              id: fieldName,
              name: fieldName.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
              value_type: 'string',
              values: [],
              allows_custom_value: true,
              error_message: err.message
            });
          }
        }
      }

      if (!correctionsMade && missingAttrsThisIteration.length > 0) {
        console.log(`\n❌ No auto-corrections possible. ${missingAttrsThisIteration.length} attributes require manual input.`);
        finalMissingAttributes = missingAttrsThisIteration;
        break;
      }

      if (correctionsMade) {
        console.log(`✅ Made corrections, will retry validation in next iteration`);
      } else {
        console.log(`No corrections made this iteration`);
        break;
      }
    }

    // If validation failed after all iterations, return missing attributes
    if (!validationSuccess) {
      if (finalMissingAttributes.length > 0) {
        // Deduplicate by ID
        const uniqueById: Record<string, any> = {};
        for (const m of finalMissingAttributes) {
          if (!uniqueById[m.id]) {
            uniqueById[m.id] = m;
          }
        }
        const uniqueMissing = Object.values(uniqueById);
        
        console.log(`\n⚠️ Validation failed after ${MAX_ITERATIONS} iterations. Returning ${uniqueMissing.length} missing attributes for manual input.`);
        
        return new Response(
          JSON.stringify({
            needs_manual_input: true,
            missing_attributes: uniqueMissing,
            category_id: itemData.category_id,
            item_id: item_id,
            new_title: new_title
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      } else {
        // Generic validation error - get the last validation response
        console.log(`Validation failed after ${MAX_ITERATIONS} iterations`);
        
        // Structure detailed error response
        const errorDetails = lastValidationErrors.map((err: any) => {
          let suggestedAction = '';
          let userFriendlyMessage = err.message;
          
          // Extract variation index if present
          let variationIndex = undefined;
          const variationMatch = err.path?.match(/variations\[(\d+)\]/);
          if (variationMatch) {
            variationIndex = parseInt(variationMatch[1]);
          }
          
          if (err.code === 'item.attribute.product_identifier.invalid_format' || 
              err.message.includes('GTIN')) {
            suggestedAction = 'Os GTINs serão removidos automaticamente. Clique em "Tentar sem GTIN"';
            userFriendlyMessage = variationIndex !== undefined 
              ? `O código GTIN da variação ${variationIndex + 1} é inválido`
              : 'O código de barras (GTIN) fornecido é inválido para esta categoria';
          } else if (err.code === 'item.pictures.max') {
            suggestedAction = 'Reduza o número de imagens do anúncio original';
            userFriendlyMessage = 'Esta categoria não permite tantas imagens';
          } else if (err.code?.includes('attribute')) {
            suggestedAction = 'Verifique o atributo no anúncio original';
            userFriendlyMessage = variationIndex !== undefined
              ? `Erro no atributo da variação ${variationIndex + 1}: ${err.message}`
              : `Atributo inválido ou obrigatório: ${err.message}`;
          }
          
          return {
            code: err.code,
            variation_index: variationIndex,
            user_friendly_message: userFriendlyMessage,
            suggested_action: suggestedAction
          };
        });
        
        // Check if errors are related to variations
        const hasVariationErrors = lastValidationErrors.some(err => 
          err.path?.includes('variation') || err.path?.includes('GTIN')
        );
        
        return new Response(
          JSON.stringify({ 
            error: hasVariationErrors ? 'Erro ao processar variações do anúncio' : 'Não foi possível duplicar o anúncio',
            user_friendly_message: hasVariationErrors 
              ? 'Algumas variações do produto têm problemas que precisam ser corrigidos'
              : 'O anúncio não pôde ser duplicado devido a problemas de validação',
            details: errorDetails,
            can_retry: gtinErrorDetected,
            suggested_action: gtinErrorDetected ? 'Tentar novamente sem GTIN' : 'Revisar dados do anúncio'
          }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        );
      }
    }

    console.log("\n✅✅✅ VALIDAÇÃO BEM SUCEDIDA! ✅✅✅");
    console.log("Prosseguindo com a criação do item...\n");

    // Log detailed payload structure before sending
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📤 PAYLOAD FINAL ESTRUTURADO:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    
    console.log(`\n🔷 NÍVEL GLOBAL (attributes):`);
    if (payload.attributes && payload.attributes.length > 0) {
      payload.attributes.forEach((attr: any) => {
        console.log(`   ✓ ${attr.id}: ${attr.value_name || attr.value_id}`);
      });
    } else {
      console.log(`   (nenhum atributo global)`);
    }

    if (payload.variations && payload.variations.length > 0) {
      console.log(`\n🔷 VARIAÇÕES (${payload.variations.length}):`);
      payload.variations.forEach((v: any, idx: number) => {
        console.log(`\n   📦 Variação ${idx + 1}:`);
        console.log(`   └─ Combinations (${v.attribute_combinations?.length || 0}):`);
        v.attribute_combinations?.forEach((c: any) => {
          console.log(`      • ${c.id} = ${c.value_name || c.value_id}`);
        });
        console.log(`   └─ Specific Attributes (${v.attributes?.length || 0}):`);
        v.attributes?.forEach((a: any) => {
          console.log(`      • ${a.id} = ${a.value_name || a.value_id}`);
        });
        console.log(`   └─ Price: R$ ${v.price}, Qty: ${v.available_quantity}`);
        if (v.seller_custom_field) {
          console.log(`   └─ SKU: ${v.seller_custom_field}`);
        }
        if (v.picture_ids && v.picture_ids.length > 0) {
          console.log(`   └─ Pictures: ${v.picture_ids.length} imagens`);
        }
      });
    }
    
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📤 ENVIANDO PARA MERCADO LIVRE...');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    // 5. Create new item with automatic retry for title/family_name errors
    console.log("🚀 Iniciando criação do item no Mercado Livre...");
    let createResponse = await fetch(`https://api.mercadolibre.com/items?access_token=${accessToken}`, {
      method: "POST",
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    // If creation fails with title or family_name error, try inverting the field
    if (!createResponse.ok) {
      const firstError = await createResponse.json();
      console.error("First item creation attempt failed:", JSON.stringify(firstError, null, 2));
      
      // Check if error is related to title or family_name
      const errorMessages = JSON.stringify(firstError).toLowerCase();
      const hasTitleOrFamilyError = errorMessages.includes('[title]') || errorMessages.includes('[family_name]');
      
      if (hasTitleOrFamilyError) {
        console.log("\n🔄 DETECTED TITLE/FAMILY_NAME ERROR - INVERTING FIELD AND RETRYING...");
        
        // Invert the field: if we used title, switch to family_name (and vice versa)
        if (payload.title) {
          console.log(`Switching from title to family_name: "${payload.title}"`);
          payload.family_name = payload.title;
          delete payload.title;
        } else if (payload.family_name) {
          console.log(`Switching from family_name to title: "${payload.family_name}"`);
          payload.title = payload.family_name;
          delete payload.family_name;
        }
        
        console.log("\n🚀 RETRY PAYLOAD:");
        console.log(JSON.stringify(payload, null, 2));
        
        // Retry with inverted field
        createResponse = await fetch(`https://api.mercadolibre.com/items?access_token=${accessToken}`, {
          method: "POST",
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });
        
        if (createResponse.ok) {
          console.log("✅ RETRY SUCCESSFUL after inverting title/family_name field!");
        }
      }
    }

    if (!createResponse.ok) {
      const createError = await createResponse.json();
      console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.error('❌ FALHA NA CRIAÇÃO DO ITEM');
      console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.error(`📌 Mensagem principal: ${createError.message || 'Sem mensagem'}`);
      console.error(`📌 Status HTTP: ${createResponse.status}`);
      
      // Log the full error object for debugging
      console.error('\n🔍 DETALHES COMPLETOS DO ERRO:');
      console.error(JSON.stringify(createError, null, 2));
      
      // Check for variation-specific errors in creation
      const causes = createError.cause || [];
      const variationCreationErrors = causes.filter((c: any) => 
        c.path?.includes('variation') || c.path?.includes('variations')
      );
      
      if (variationCreationErrors.length > 0) {
        console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.error('⚠️  ERROS ESPECÍFICOS EM VARIAÇÕES NA CRIAÇÃO:');
        console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        variationCreationErrors.forEach((err: any, idx: number) => {
          const varMatch = err.path?.match(/variations\[(\d+)\]/);
          const varIndex = varMatch ? parseInt(varMatch[1]) : -1;
          console.error(`\n❌ ERRO ${idx + 1}/${variationCreationErrors.length}:`);
          console.error(`   📍 Variação: ${varIndex >= 0 ? `#${varIndex + 1}` : 'desconhecida'}`);
          console.error(`   📍 Caminho: ${err.path || 'não especificado'}`);
          console.error(`   📍 Código: ${err.code || 'não especificado'}`);
          console.error(`   📍 Mensagem: ${err.message || 'não especificado'}`);
          
          // Log the specific variation data if we can identify it
          if (varIndex >= 0 && payload.variations && payload.variations[varIndex]) {
            const problematicVar = payload.variations[varIndex];
            console.error(`   📦 Dados da variação problemática:`);
            console.error(`      - Combinations: ${JSON.stringify(problematicVar.attribute_combinations)}`);
            console.error(`      - Attributes: ${JSON.stringify(problematicVar.attributes)}`);
            console.error(`      - Price: ${problematicVar.price}`);
            console.error(`      - Quantity: ${problematicVar.available_quantity}`);
            console.error(`      - SKU: ${problematicVar.seller_custom_field || '❌ NÃO DEFINIDO'}`);
            console.error(`      - Pictures: ${problematicVar.picture_ids?.length || 0} imagens`);
          }
        });
        console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
      }
      
      // Log ALL errors, not just variation-specific ones
      if (causes.length > 0) {
        console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.error('📋 TODOS OS ERROS RETORNADOS PELO MERCADO LIVRE:');
        console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        causes.forEach((err: any, idx: number) => {
          console.error(`\n[${idx + 1}/${causes.length}]`);
          console.error(`  Path: ${err.path || 'N/A'}`);
          console.error(`  Code: ${err.code || 'N/A'}`);
          console.error(`  Message: ${err.message || 'N/A'}`);
          if (err.validation_field_errors) {
            console.error(`  Validation errors: ${JSON.stringify(err.validation_field_errors)}`);
          }
        });
        console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
      }
      
      // Build detailed error response for frontend
      const errorDetails = causes.map((err: any, idx: number) => {
        const varMatch = err.path?.match(/variations\[(\d+)\]/);
        const varIndex = varMatch ? parseInt(varMatch[1]) : -1;
        
        return {
          index: idx + 1,
          variation_index: varIndex >= 0 ? varIndex + 1 : null,
          path: err.path || 'N/A',
          code: err.code || 'N/A',
          message: err.message || 'N/A',
          validation_errors: err.validation_field_errors || null
        };
      });
      
      // Return structured error to frontend
      return new Response(
        JSON.stringify({
          error: 'Falha ao duplicar anúncio',
          mercadolivre_error: createError.message || 'Erro desconhecido',
          status: createResponse.status,
          total_errors: causes.length,
          variation_errors: variationCreationErrors.length,
          details: errorDetails,
          raw_error: createError // Include full error for debugging
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    const newItem = await createResponse.json();
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('🎉 ITEM CRIADO COM SUCESSO! 🎉');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`📦 ID do novo item: ${newItem.id}`);
    console.log(`🔗 Permalink: ${newItem.permalink || 'Não disponível'}`);
    if (newItem.variations && newItem.variations.length > 0) {
      console.log(`✅ Variações criadas: ${newItem.variations.length}`);
    }
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    // 6. Add description if available
    if (description) {
      console.log("Adding description to new item...");
      const descAddResponse = await fetch(`https://api.mercadolibre.com/items/${newItem.id}/description`, {
        method: "POST",
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ plain_text: description })
      });

      if (descAddResponse.ok) {
        console.log("Description added successfully");
      } else {
        console.log("Failed to add description, but item was created successfully");
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        new_item_id: newItem.id,
        permalink: newItem.permalink
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.error('❌ ERRO CRÍTICO NA EDGE FUNCTION');
    console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.error("Stack trace:", error.stack);
    console.error("Error completo:", JSON.stringify(error, null, 2));
    console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    
    return new Response(
      JSON.stringify({ 
        error: error.message,
        error_type: 'internal_error',
        stack: error.stack
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
