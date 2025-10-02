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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { owner_id, item_id, new_title, gtin, manual_attributes } = await req.json();

    if (!owner_id || !item_id || !new_title) {
      throw new Error("owner_id, item_id, and new_title are required");
    }

    console.log(`Duplicating item ${item_id} with new title: ${new_title}`, manual_attributes ? 'with manual attributes' : '');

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

    let accessToken = tokenData.access_token;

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
    const missingPreValidation: any[] = [];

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
              console.log('Charts data structure:', JSON.stringify(chartsData, null, 2));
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

                console.log(`Row: ${fullRowId}, resolved SIZE label:`, sizeValue);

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
            console.log('Complete mapping:', Array.from(sizeGridMapping.entries()));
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
      title: new_title,
      category_id: itemData.category_id,
      price: itemData.price,
      currency_id: itemData.currency_id,
      available_quantity: itemData.available_quantity,
      buying_mode: itemData.buying_mode,
      listing_type_id: itemData.listing_type_id,
      condition: itemData.condition,
    };

    // Add pictures
    if (itemData.pictures && itemData.pictures.length > 0) {
      payload.pictures = itemData.pictures.map((pic: any) => ({
        source: pic.secure_url || pic.url
      }));
    }

    // Add attributes - filter empty values and non-modifiable attributes
    if (itemData.attributes && itemData.attributes.length > 0) {
      const nonModifiableAttributes = [
        'HAZMAT_TRANSPORTABILITY',
        'IS_DANGEROUS_GOOD',
        'IS_TOM_BRAND',
        'IS_EMERGING_BRAND',
        'IS_HIGHLIGHT_BRAND',
        'FILTRABLE_GENDER',
        'AGE_GROUP', // ML returns "not modifiable" error for this
        'SIZE',  // SIZE goes in variations, not at item level
        'SIZE_GRID_ROW_ID', // SIZE_GRID_ROW_ID goes in variations, not at item level
        'COLOR' // COLOR goes in variations
      ];
      
      const filtered = itemData.attributes
        .filter((attr: any) => {
          // Skip if attribute is in non-modifiable list
          if (nonModifiableAttributes.includes(attr.id)) {
            console.log(`Skipping non-modifiable attribute: ${attr.id}`);
            return false;
          }
          
          // Skip if value is empty or null
          if (!attr.value_name || attr.value_name.trim() === "" || attr.value_name === null) {
            console.log(`Skipping empty attribute: ${attr.id}`);
            return false;
          }
          
          return true;
        })
        .map((attr: any) => ({
          id: attr.id,
          value_name: attr.value_name
        }));

      // Apply manual attributes if provided
      if (manual_attributes && typeof manual_attributes === 'object') {
        for (const [attrId, attrValue] of Object.entries(manual_attributes)) {
          if (attrValue && typeof attrValue === 'string') {
            // Remove existing if present
            const existingIndex = filtered.findIndex((a: any) => a.id === attrId);
            if (existingIndex >= 0) {
              filtered.splice(existingIndex, 1);
            }
            // Add manual value - use value_id for SIZE_GRID_ROW_ID
            if (attrId === 'SIZE_GRID_ROW_ID') {
              filtered.push({ id: attrId, value_id: attrValue });
              console.log(`Applied manual attribute ${attrId} with value_id: ${attrValue}`);
            } else {
              filtered.push({ id: attrId, value_name: attrValue });
              console.log(`Applied manual attribute ${attrId} with value_name: ${attrValue}`);
            }
          }
        }
      }

      // Inject GTIN if provided and not present
      const hasGtin = filtered.some((a: any) => a.id === 'GTIN');
      if (!hasGtin && typeof gtin === 'string' && gtin.trim().length > 0) {
        filtered.push({ id: 'GTIN', value_name: gtin.trim() });
        console.log('Injected GTIN from request body');
      }

      // Inject SIZE_GRID_ID at item level if detected and not already present
      const hasSizeGridId = filtered.some((a: any) => a.id === 'SIZE_GRID_ID');
      if (!hasSizeGridId && detectedSizeGridId) {
        filtered.push({ id: 'SIZE_GRID_ID', value_id: detectedSizeGridId });
        console.log(`Injected SIZE_GRID_ID at item level: ${detectedSizeGridId}`);
      }

      payload.attributes = filtered;
      console.log(`Final attributes: ${payload.attributes.length} (original: ${itemData.attributes.length})`);
      console.log("📋 ITEM ATTRIBUTES:", JSON.stringify(payload.attributes, null, 2));
    }

    // Add variations if the item has them (important for items with SIZE_GRID)
    if (itemData.variations && itemData.variations.length > 0) {
      console.log(`Item has ${itemData.variations.length} variations, copying them...`);
      
      payload.variations = itemData.variations.map((variation: any, varIndex: number) => {
        const varPayload: any = {
          price: variation.price,
          available_quantity: variation.available_quantity,
          attribute_combinations: []
        };

        // Copy all attribute combinations from the original variation
        if (variation.attribute_combinations && variation.attribute_combinations.length > 0) {
          varPayload.attribute_combinations = variation.attribute_combinations.map((attr: any) => {
            // SIZE_GRID_ROW_ID must use value_id, others use value_name
            if (attr.id === 'SIZE_GRID_ROW_ID') {
              return { id: attr.id, value_id: attr.value_id || attr.value_name };
            }
            return { id: attr.id, value_name: attr.value_name };
          });
        }

        // Check if this variation has SIZE attribute
        const sizeAttr = varPayload.attribute_combinations?.find((a: any) => a.id === 'SIZE');
        const hasSizeGridRowId = varPayload.attribute_combinations?.some((a: any) => a.id === 'SIZE_GRID_ROW_ID');
        
        console.log(`Variation ${varIndex}: SIZE="${sizeAttr?.value_name}", has SIZE_GRID_ROW_ID: ${hasSizeGridRowId}`);
        
        // If has SIZE but missing SIZE_GRID_ROW_ID, MUST add it
        if (sizeAttr && !hasSizeGridRowId) {
          const sizeLabel = sizeAttr.value_name;
          const normalizedSize = normalize(sizeLabel);
          
          console.log(`Variation ${varIndex}: Looking up SIZE "${sizeLabel}" (normalized: "${normalizedSize}")`);
          console.log(`Available mappings: ${Array.from(sizeGridMapping.keys()).join(', ')}`);
          
          const mappedInfo = sizeGridMapping.get(normalizedSize);
          
          if (mappedInfo) {
            // Use the full format: grid_id:row_id
            const fullValueId = `${mappedInfo.grid_id}:${mappedInfo.row_id}`;
            varPayload.attribute_combinations.push({ 
              id: 'SIZE_GRID_ROW_ID', 
              value_id: fullValueId 
            });
            console.log(`✅ Variation ${varIndex}: Mapped SIZE "${sizeLabel}" -> SIZE_GRID_ROW_ID: ${fullValueId}`);
          } else {
            // Cannot map automatically - CRITICAL ERROR
            console.error(`❌ CRITICAL: Variation ${varIndex} - Cannot map SIZE "${sizeLabel}" (normalized: "${normalizedSize}")`);
            console.error(`Available mappings:`, Array.from(sizeGridMapping.entries()));
            
            if (sizeGridOptions.length > 0) {
              missingPreValidation.push({
                id: 'SIZE_GRID_ROW_ID',
                name: allAttributesMap?.get?.('SIZE_GRID_ROW_ID')?.name || 'Linha da grade de tamanho',
                value_type: 'list',
                values: sizeGridOptions,
                allows_custom_value: false,
                error_message: `❌ Tamanho "${sizeLabel}" não foi mapeado para SIZE_GRID_ROW_ID (variação ${varIndex + 1})`
              });
            } else {
              console.error('⚠️ No size grid options available - cannot provide manual input options');
            }
          }
        } else if (!sizeAttr) {
          console.log(`Variation ${varIndex}: No SIZE attribute found`);
        } else {
          console.log(`Variation ${varIndex}: SIZE_GRID_ROW_ID already present`);
        }

        console.log(`Variation ${varIndex} final attributes:`, varPayload.attribute_combinations.map((a: any) => 
          `${a.id}=${a.value_id || a.value_name}`
        ).join(', '));

        // Add picture IDs if they exist
        if (variation.picture_ids && variation.picture_ids.length > 0) {
          varPayload.picture_ids = variation.picture_ids;
        }

        // Add seller_custom_field if exists in variation
        if (variation.seller_custom_field) {
          varPayload.seller_custom_field = variation.seller_custom_field;
        }

        console.log(`📦 VARIATION ${varIndex} COMPLETE:`, JSON.stringify(varPayload, null, 2));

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

    // Add description
    if (description) {
      payload.description = description;
    }

    // Add seller_custom_field if applicable
    if (itemData.seller_custom_field) {
      payload.seller_custom_field = itemData.seller_custom_field;
    }

    console.log("✅ PAYLOAD FINAL COMPLETO:");
    console.log(JSON.stringify(payload, null, 2));
    console.log("==========================================");

    // 4. Validate payload
    // If we already know some required attributes are missing and we can provide options, short-circuit to manual input
    if (missingPreValidation.length > 0) {
      // Deduplicate missing attributes by ID
      const uniqueById: Record<string, any> = {};
      for (const m of missingPreValidation) {
        if (!uniqueById[m.id]) {
          uniqueById[m.id] = m;
        }
      }
      const uniqueMissing = Object.values(uniqueById);
      
      console.log(`Pre-validation: ${uniqueMissing.length} missing attributes detected:`);
      uniqueMissing.forEach(attr => {
        console.log(`  - ${attr.id}: ${attr.error_message}`);
        console.log(`    Available options: ${attr.values?.length || 0}`);
      });
      
      return new Response(
        JSON.stringify({
          needs_manual_input: true,
          missing_attributes: uniqueMissing,
          category_id: itemData.category_id,
          item_id: item_id,
          new_title: new_title
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log("Validating payload...");
    const validateResponse = await fetch("https://api.mercadolibre.com/items/validate", {
      method: "POST",
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!validateResponse.ok) {
      const validationError = await validateResponse.json();
      console.error("Validation failed:", JSON.stringify(validationError, null, 2));
      
      // Extract only ERROR type causes (ignore warnings)
      const errors = validationError.cause?.filter((c: any) => c.type === 'error') || [];
      
      if (errors.length > 0) {
        // Extract missing attributes that need manual input
        const missingRequiredAttrs: any[] = [];
        
          errors.forEach((err: any) => {
            if (err.code === 'item.attribute.missing_conditional_required' || 
                err.code.includes('missing.fashion_grid') ||
                err.code.includes('missing')) {
              // Try to extract attribute ID from error message
              const attrMatch = err.message.match(/Attribute \[([^\]]+)\]/);
              if (attrMatch) {
                const attrId = attrMatch[1];
                const attrInfo = (requiredAttributesMap?.get?.(attrId)) || (typeof allAttributesMap !== 'undefined' ? allAttributesMap.get(attrId) : undefined);
                if (attrInfo) {
                  missingRequiredAttrs.push({
                    id: attrId,
                    name: attrInfo.name,
                    value_type: attrInfo.value_type,
                    values: attrInfo.values,
                    allows_custom_value: attrInfo.allows_custom_value,
                    error_message: err.message
                  });
                } else {
                  // Fallback when attribute not present in required map
                  missingRequiredAttrs.push({
                    id: attrId,
                    name: attrId,
                    value_type: 'string',
                    values: [],
                    allows_custom_value: true,
                    error_message: err.message
                  });
                }
              }
            }
          });
        
        // If we found missing required attributes, return them for manual input
        if (missingRequiredAttrs.length > 0) {
          console.log(`Returning ${missingRequiredAttrs.length} missing attributes for manual input`);
          return new Response(
            JSON.stringify({ 
              needs_manual_input: true,
              missing_attributes: missingRequiredAttrs,
              category_id: itemData.category_id,
              item_id: item_id,
              new_title: new_title
            }),
            { 
              status: 400, 
              headers: { ...corsHeaders, "Content-Type": "application/json" } 
            }
          );
        }
        
        // Generic error if we couldn't extract attribute info
        let errorMessage = "❌ Falha na validação do anúncio:\n\n";
        errors.forEach((err: any) => {
          errorMessage += `❌ ${err.message}\n`;
        });
        
        return new Response(
          JSON.stringify({ 
            error: errorMessage,
            validation_details: validationError 
          }),
          { 
            status: 400, 
            headers: { ...corsHeaders, "Content-Type": "application/json" } 
          }
        );
      }
      
      // If only warnings, log them but continue
      console.log("Validation warnings (continuing):", validationError.cause);
    }

    console.log("Validation successful");

    // 5. Create new item
    console.log("Creating new item...");
    const createResponse = await fetch(`https://api.mercadolibre.com/items?access_token=${accessToken}`, {
      method: "POST",
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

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
      
      return new Response(
        JSON.stringify({ 
          error: errorMessage,
          creation_details: createError 
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    const newItem = await createResponse.json();
    console.log("Item created successfully:", newItem.id);

    return new Response(
      JSON.stringify({ 
        new_item_id: newItem.id,
        status: "created",
        permalink: newItem.permalink
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("Error in ml-duplicate-item:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
