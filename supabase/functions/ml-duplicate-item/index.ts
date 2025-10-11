import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { owner_id, item_id, new_title, gtin, manual_attributes, long_tail, ignore_gtin } = await req.json();

    if (!owner_id || !item_id || !new_title) {
      throw new Error("owner_id, item_id, and new_title are required");
    }

    console.log(`Duplicating item ${item_id} with new title: ${new_title}`, manual_attributes ? 'with manual attributes' : '', long_tail ? `with long_tail: ${long_tail}` : '', ignore_gtin ? 'IGNORING GTIN' : '');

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
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`📦 Tipo de produto: ${productInfo.hasVariations ? 'COM VARIAÇÕES' : 'SIMPLES'}`);
    if (productInfo.hasVariations) {
      console.log(`   ${productInfo.variationCount} variações com: ${productInfo.variationTypes.join(', ')}`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      
      itemData.variations.forEach((v: any, idx: number) => {
        console.log(`\n📍 Variação ${idx + 1}:`);
        console.log(`   Combinações:`, v.attribute_combinations?.map((a: any) => 
          `${a.id}=${a.value_name || a.value_id}`
        ).join(', '));
        console.log(`   Quantidade: ${v.available_quantity}`);
        console.log(`   Preço: ${v.price}`);
        const hasGtin = v.attributes?.some((a: any) => a.id === 'GTIN');
        console.log(`   Tem GTIN: ${hasGtin ? 'Sim' : 'Não (será gerado automaticamente)'}`);
      });
      console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    } else {
      console.log('   EAN será gerado automaticamente se necessário');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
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
      console.log(`Required attributes for category: ${Array.from(requiredAttributesMap.keys()).join(', ')}`);
    } else {
      console.log("Could not fetch category attributes, will proceed with available data");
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

    // Add attributes - preserve BOTH value_id and value_name
    if (itemData.attributes && itemData.attributes.length > 0) {
      const nonModifiableAttributes = [
        'HAZMAT_TRANSPORTABILITY',
        'IS_DANGEROUS_GOOD',
        'IS_TOM_BRAND',
        'IS_EMERGING_BRAND',
        'IS_HIGHLIGHT_BRAND',
        'FILTRABLE_GENDER',
        'AGE_GROUP',
        'SIZE',
        'SIZE_GRID_ROW_ID',
        'COLOR',
        'FAMILY_ID' // ALWAYS remove family_id - it's auto-generated by ML
      ];
      
      const filtered = itemData.attributes
        .filter((attr: any) => {
          if (nonModifiableAttributes.includes(attr.id)) {
            console.log(`Skipping non-modifiable attribute: ${attr.id}`);
            return false;
          }
          
          // Keep attributes even if value_name is empty, as long as value_id exists
          const hasValue = attr.value_name || attr.value_id;
          if (!hasValue) {
            console.log(`Skipping attribute with no value: ${attr.id}`);
            return false;
          }
          
          return true;
        })
        .map((attr: any) => {
          const result: any = { id: attr.id };
          
          // Preserve both value_id and value_name
          if (attr.value_id) result.value_id = attr.value_id;
          if (attr.value_name) result.value_name = attr.value_name;
          
          console.log(`Mapped attribute ${attr.id}: value_id=${attr.value_id}, value_name=${attr.value_name}`);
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

      // Inject GTIN only if provided and not ignored
      const hasGtin = filtered.some((a: any) => a.id === 'GTIN');
      if (!ignore_gtin && !hasGtin && typeof gtin === 'string' && gtin.trim().length > 0) {
        filtered.push({ id: 'GTIN', value_name: gtin.trim() });
        console.log('Injected GTIN from request body');
      } else if (ignore_gtin) {
        // Remove GTIN if ignore flag is set
        const nonGtinFiltered = filtered.filter((a: any) => a.id !== 'GTIN');
        if (nonGtinFiltered.length < filtered.length) {
          console.log('Removed GTIN due to ignore_gtin flag');
        }
        payload.attributes = nonGtinFiltered;
      } else {
        payload.attributes = filtered;
      }
      
      if (!ignore_gtin) {
        console.log(`Final attributes: ${payload.attributes.length} (original: ${itemData.attributes.length})`);
      } else {
        console.log(`Final attributes: ${payload.attributes.length} (GTIN removed)`);
      }
      
      // Apply long_tail to MODEL or LINE (priority MODEL > LINE)
      if (long_tail && typeof long_tail === 'string' && long_tail.trim().length > 0) {
        console.log(`Applying long_tail: ${long_tail}`);
        
        // First try MODEL
        const modelIndex = payload.attributes.findIndex((a: any) => a.id === 'MODEL');
        if (modelIndex >= 0) {
          payload.attributes[modelIndex].value_name = long_tail.trim();
          console.log(`✅ Applied long_tail to MODEL: ${long_tail}`);
        } else {
          // If MODEL not found, try LINE
          const lineIndex = payload.attributes.findIndex((a: any) => a.id === 'LINE');
          if (lineIndex >= 0) {
            payload.attributes[lineIndex].value_name = long_tail.trim();
            console.log(`✅ Applied long_tail to LINE: ${long_tail}`);
          } else {
            console.log(`⚠️ Neither MODEL nor LINE found in attributes, long_tail not applied`);
          }
        }
      }
    }

    // Add variations if the item has them
    if (itemData.variations && itemData.variations.length > 0) {
      console.log(`Item has ${itemData.variations.length} variations, copying them...`);
      
      payload.variations = itemData.variations.map((variation: any, varIndex: number) => {
        const varPayload: any = {
          price: variation.price,
          available_quantity: variation.available_quantity,
          attribute_combinations: [],
          attributes: []
        };

        // Copy attribute_combinations with both value_id and value_name
        if (variation.attribute_combinations && variation.attribute_combinations.length > 0) {
          varPayload.attribute_combinations = variation.attribute_combinations.map((attr: any) => {
            const combo: any = { id: attr.id };
            if (attr.value_id) combo.value_id = attr.value_id;
            if (attr.value_name) combo.value_name = attr.value_name;
            return combo;
          });
        }

        // Copy attributes with both value_id and value_name
        if (variation.attributes && variation.attributes.length > 0) {
          varPayload.attributes = variation.attributes.map((attr: any) => {
            const result: any = { id: attr.id };
            if (attr.value_id) result.value_id = attr.value_id;
            if (attr.value_name) result.value_name = attr.value_name;
            
            // Fallback for SIZE_GRID_ROW_ID
            if (attr.id === 'SIZE_GRID_ROW_ID' && !result.value_name && !result.value_id) {
              result.value_name = attr.value_name || attr.value_id;
            }
            return result;
          });
        }
        
        // Generate automatic GTIN for each variation
        if (!ignore_gtin) {
          const hasGtinInVariation = (varPayload.attributes || []).some((a: any) => a.id === 'GTIN');
          
          if (!hasGtinInVariation) {
            const variationGtin = generateGTIN13();
            varPayload.attributes = varPayload.attributes || [];
            varPayload.attributes.push({
              id: 'GTIN',
              value_name: variationGtin
            });
            console.log(`  ✅ Variation ${varIndex + 1}: Generated automatic GTIN ${variationGtin}`);
          }
        } else {
          // Remove GTIN from variation if ignore flag is set
          varPayload.attributes = (varPayload.attributes || []).filter((a: any) => a.id !== 'GTIN');
        }

        // Ensure SIZE_GRID_ROW_ID exists for SIZE variations
        const sizeCombo = variation.attribute_combinations?.find((a: any) => a.id === 'SIZE');
        const hasSizeGridRowId = (varPayload.attributes || []).some((a: any) => a.id === 'SIZE_GRID_ROW_ID');
        if (sizeCombo && !hasSizeGridRowId) {
          const sizeLabelNorm = normalize(sizeCombo.value_name || sizeCombo.value_id);
          const mapped = sizeGridMapping.get(sizeLabelNorm);

          if (mapped) {
            varPayload.attributes = varPayload.attributes || [];
            varPayload.attributes.push({ id: 'SIZE_GRID_ROW_ID', value_name: `${mapped.grid_id}:${mapped.row_id}` });
          } else if (detectedSizeGridId && (sizeCombo.value_name || sizeCombo.value_id)) {
            const opt = sizeGridOptions.find(o => normalize(o.name) === sizeLabelNorm && o.grid_id === detectedSizeGridId);
            if (opt) {
              varPayload.attributes = varPayload.attributes || [];
              varPayload.attributes.push({ id: 'SIZE_GRID_ROW_ID', value_name: opt.id });
            }
          }
        }

        // Copy pictures
        if (variation.picture_ids && variation.picture_ids.length > 0) {
          varPayload.picture_ids = [...variation.picture_ids];
        }

        if (variation.seller_custom_field) {
          varPayload.seller_custom_field = variation.seller_custom_field;
        }

        return varPayload;
      });
      
      console.log(`Variations configured: ${payload.variations.length}`);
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

    if (itemData.seller_custom_field) {
      payload.seller_custom_field = itemData.seller_custom_field;
    }

    // ========== AUTO-CORRECTION LOOP WITH VALIDATION ==========
    console.log("🔄 Starting auto-correction loop with validation...");
    
    // Log final payload before validation
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📦 PAYLOAD FINAL PARA VALIDAÇÃO MERCADO LIVRE:');
    console.log(JSON.stringify(payload, null, 2));
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    
    const MAX_ITERATIONS = 3;
    let validationSuccess = false;
    let finalMissingAttributes: any[] = [];
    let lastValidationErrors: any[] = [];
    let gtinErrorDetected = false;
    
    for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
      console.log(`\n📍 Validation iteration ${iteration}/${MAX_ITERATIONS}`);
      console.log("Current payload attributes:", (payload.attributes || []).map((a: any) => `${a.id}=${a.value_name || a.value_id}`).join(', '));
      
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
      console.log(`⚠️ Validation failed on iteration ${iteration}:`, JSON.stringify(validationError, null, 2));
      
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
        
        // Check for GTIN format errors (including in variations)
        if (err.code === 'item.attribute.product_identifier.invalid_format' || 
            err.path?.includes('variation') && err.message?.toLowerCase().includes('gtin') ||
            err.message?.toLowerCase().includes('gtin') ||
            err.message.includes('product_identifier')) {
          console.log(`    Detected GTIN invalid format error`);
          gtinErrorDetected = true;
          
          // Extract variation index if present in error
          let variationIndex = -1;
          const variationMatch = err.path?.match(/variations\[(\d+)\]/);
          if (variationMatch) {
            variationIndex = parseInt(variationMatch[1]);
            console.log(`    Error in variation ${variationIndex + 1}`);
          }
          
          // Remove GTIN from main attributes
          const beforeCount = payload.attributes.length;
          payload.attributes = payload.attributes.filter((attr: any) => attr.id !== 'GTIN');
          
          if (payload.attributes.length < beforeCount) {
            console.log(`    ✅ Removed invalid GTIN from main attributes`);
            correctionsMade = true;
          }
          
          // Also remove from variations if present
          if (payload.variations && payload.variations.length > 0) {
            payload.variations = payload.variations.map((variation: any) => {
              if (variation.attributes) {
                const beforeVarCount = variation.attributes.length;
                variation.attributes = variation.attributes.filter((attr: any) => attr.id !== 'GTIN');
                if (variation.attributes.length < beforeVarCount) {
                  console.log(`    ✅ Removed invalid GTIN from variation`);
                }
              }
              return variation;
            });
            correctionsMade = true;
          }
          continue;
        }
        
        // Handle picture limit errors
        if (err.code === 'item.pictures.max') {
          console.log(`    Detected picture limit error`);
          
          // Extract max pictures allowed from error message
          const maxMatch = err.message.match(/(\d+)\s+pictures/i);
          
          if (maxMatch && payload.pictures && payload.pictures.length > 0) {
            const maxAllowed = parseInt(maxMatch[1]);
            
            // Calculate total picture references including variations
            let totalPictureReferences = payload.pictures.length;
            const allVariationPictureIds = new Set<string>();
            
            if (payload.variations && payload.variations.length > 0) {
              payload.variations.forEach((variation: any) => {
                if (variation.picture_ids && variation.picture_ids.length > 0) {
                  variation.picture_ids.forEach((id: string) => allVariationPictureIds.add(id));
                }
              });
            }
            
            // ML counts: main pictures array + all picture_id references in variations
            const variationPictureCount = allVariationPictureIds.size;
            totalPictureReferences = payload.pictures.length + variationPictureCount;
            
            console.log(`    Main pictures: ${payload.pictures.length}`);
            console.log(`    Unique picture_ids in variations: ${variationPictureCount}`);
            console.log(`    Total picture references: ${totalPictureReferences}, Max allowed: ${maxAllowed}`);
            
            if (totalPictureReferences > maxAllowed) {
              // Strategy: Reduce variations to have fewer pictures per variation
              // Keep all main pictures but limit picture_ids per variation
              
              const targetPicturesPerVariation = Math.floor((maxAllowed - payload.pictures.length) / (payload.variations?.length || 1));
              console.log(`    Target pictures per variation: ${targetPicturesPerVariation}`);
              
              if (targetPicturesPerVariation > 0 && payload.variations) {
                payload.variations = payload.variations.map((variation: any, idx: number) => {
                  if (variation.picture_ids && variation.picture_ids.length > targetPicturesPerVariation) {
                    const originalCount = variation.picture_ids.length;
                    variation.picture_ids = variation.picture_ids.slice(0, targetPicturesPerVariation);
                    console.log(`    ✅ Variation ${idx + 1}: Reduced pictures from ${originalCount} to ${targetPicturesPerVariation}`);
                  }
                  return variation;
                });
                correctionsMade = true;
              } else {
                // If we can't fit variations, reduce main pictures array
                const reducedMainCount = Math.max(1, Math.floor(maxAllowed / 2));
                console.log(`    ⚠️ Cannot fit variations, reducing main pictures to ${reducedMainCount}`);
                payload.pictures = payload.pictures.slice(0, reducedMainCount);
                
                // Remove picture_ids from variations since we reduced main array
                if (payload.variations) {
                  payload.variations = payload.variations.map((variation: any) => {
                    delete variation.picture_ids;
                    return variation;
                  });
                }
                correctionsMade = true;
              }
              continue;
            }
          }
        }
        
        // Extract attribute ID from error message
        const attrMatch = err.message.match(/Attribute \[([^\]]+)\]/) || 
                         err.message.match(/attribute: ([A-Z_]+)/) ||
                         err.message.match(/\[([A-Z_]+)\]/);
        
        if (!attrMatch) {
          console.log(`    Could not extract attribute ID from error message`);
          continue;
        }

        const attrId = attrMatch[1];
        console.log(`    Extracted attribute ID: ${attrId}`);
        
        // Check if it's a conditional attribute
        if (err.code === 'item.attribute.missing_conditional_required') {
          const isActive = isConditionalActive(attrId, payload);
          
          if (!isActive) {
            console.log(`    ${attrId} is conditional but not active, skipping`);
            continue;
          }
          
          console.log(`    ${attrId} is conditional AND active, attempting auto-correction`);
        }
        
        // Check if attribute already exists
        const existingAttr = payload.attributes?.find((a: any) => a.id === attrId);
        if (existingAttr) {
          console.log(`    ${attrId} already in payload, skipping`);
          continue;
        }
        
        // Try to get attribute definition
        const attrDef = allAttributesMap.get(attrId);
        
        if (!attrDef) {
          console.log(`    No definition found for ${attrId}, adding to missing list`);
          missingAttrsThisIteration.push({
            id: attrId,
            name: attrId,
            value_type: 'string',
            values: [],
            allows_custom_value: true,
            error_message: err.message
          });
          continue;
        }

        // Try to auto-inject
        let injected = false;

        // Strategy 1: Single allowed value
        if (attrDef.values && attrDef.values.length === 1) {
          const val = attrDef.values[0];
          payload.attributes = payload.attributes || [];
          const newAttr: any = { id: attrId };
          if (val.id) newAttr.value_id = val.id;
          if (val.name) newAttr.value_name = val.name;
          payload.attributes.push(newAttr);
          console.log(`    ✅ Auto-injected ${attrId} with single value: ${val.name}`);
          correctionsMade = true;
          injected = true;
        }
        
        // Strategy 2: Default value
        if (!injected && attrDef.tags?.default_value) {
          payload.attributes = payload.attributes || [];
          payload.attributes.push({ id: attrId, value_name: attrDef.tags.default_value });
          console.log(`    ✅ Auto-injected ${attrId} with default: ${attrDef.tags.default_value}`);
          correctionsMade = true;
          injected = true;
        }
        
        // Strategy 3: Boolean default to false
        if (!injected && attrDef.value_type === 'boolean') {
          payload.attributes = payload.attributes || [];
          payload.attributes.push({ id: attrId, value_name: 'false' });
          console.log(`    ✅ Auto-injected boolean ${attrId} with default: false`);
          correctionsMade = true;
          injected = true;
        }
        
        // Strategy 4: Reinforce SIZE_GRID_ROW_ID mapping if missing
        if (!injected && attrId === 'SIZE_GRID_ROW_ID' && hasSizeVariations && detectedSizeGridId) {
          console.log(`    Attempting to reinforce SIZE_GRID_ROW_ID mapping...`);
          // This should have been done in variations, log for debugging
          console.log(`    SIZE_GRID_ID detected: ${detectedSizeGridId}, mapping size: ${sizeGridMapping.size}`);
        }

        if (!injected) {
          console.log(`    ❌ Could not auto-inject ${attrId}, adding to missing list`);
          missingAttrsThisIteration.push({
            id: attrId,
            name: attrDef.name || attrId,
            value_type: attrDef.value_type || 'string',
            values: attrDef.values || [],
            allows_custom_value: attrDef.allows_custom_value || false,
            error_message: err.message
          });
        }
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

    console.log("✅ Validation successful, proceeding with item creation");

    // Log complete payload before creation
    console.log("\n=== FINAL PAYLOAD BEING SENT TO MERCADO LIVRE ===");
    console.log(JSON.stringify(payload, null, 2));
    console.log("=== END OF PAYLOAD ===");

    // 5. Create new item with automatic retry for title/family_name errors
    console.log("\nCreating new item...");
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
      console.error("Item creation failed:", JSON.stringify(createError, null, 2));
      
      let errorMessage = "Failed to create item: ";
      if (createError.message) {
        errorMessage += createError.message;
      }
      if (createError.cause && createError.cause.length > 0) {
        errorMessage += "\n" + createError.cause.map((c: any) => 
          `${c.code}: ${c.message}`
        ).join("\n");
      }
      
      throw new Error(errorMessage);
    }

    const newItem = await createResponse.json();
    console.log(`New item created successfully: ${newItem.id}`);
    console.log(`Permalink: ${newItem.permalink || 'Not available'}`);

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
    console.error("Error in ml-duplicate-item:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
