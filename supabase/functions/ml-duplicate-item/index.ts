import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { owner_id, item_id, new_title, gtin } = await req.json();

    if (!owner_id || !item_id || !new_title) {
      throw new Error("owner_id, item_id, and new_title are required");
    }

    console.log(`Duplicating item ${item_id} with new title: ${new_title}`);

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

    // 1.5. Get category required attributes
    console.log(`Fetching required attributes for category ${itemData.category_id}...`);
    const categoryResponse = await fetch(`https://api.mercadolibre.com/categories/${itemData.category_id}/attributes`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    let requiredAttributes: string[] = [];
    if (categoryResponse.ok) {
      const categoryData = await categoryResponse.json();
      requiredAttributes = categoryData
        .filter((attr: any) => attr.tags?.required === true)
        .map((attr: any) => attr.id);
      console.log(`Required attributes for category: ${requiredAttributes.join(', ')}`);
    } else {
      console.log("Could not fetch category attributes, will proceed with available data");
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
        'SIZE',  // SIZE vai nas variations, não no item principal
        'SIZE_GRID_ROW_ID'  // SIZE_GRID_ROW_ID vai nas variations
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

      // Check for missing required attributes and add defaults
      const defaultValues: Record<string, string> = {
        'AGE_GROUP': 'Adultos',
        'GENDER': 'Sem gênero',
        'ITEM_CONDITION': 'Novo'
      };

      for (const reqAttr of requiredAttributes) {
        // Skip if already in filtered attributes or in variations
        if (filtered.some((a: any) => a.id === reqAttr)) continue;
        if (nonModifiableAttributes.includes(reqAttr)) continue;
        if (reqAttr === 'SIZE' || reqAttr === 'SIZE_GRID_ROW_ID') continue; // These go in variations

        // Add default value if available
        if (defaultValues[reqAttr]) {
          filtered.push({ id: reqAttr, value_name: defaultValues[reqAttr] });
          console.log(`Added missing required attribute ${reqAttr} with default value: ${defaultValues[reqAttr]}`);
        } else {
          console.log(`Warning: Required attribute ${reqAttr} is missing and has no default value`);
        }
      }

      // Inject GTIN if provided and not present
      const hasGtin = filtered.some((a: any) => a.id === 'GTIN');
      if (!hasGtin && typeof gtin === 'string' && gtin.trim().length > 0) {
        filtered.push({ id: 'GTIN', value_name: gtin.trim() });
        console.log('Injected GTIN from request body');
      }

      payload.attributes = filtered;
      console.log(`Final attributes: ${payload.attributes.length} (original: ${itemData.attributes.length})`);
    }

    // Add variations if the item has them (important for items with SIZE_GRID)
    if (itemData.variations && itemData.variations.length > 0) {
      console.log(`Item has ${itemData.variations.length} variations, copying them...`);
      
      payload.variations = itemData.variations.map((variation: any) => {
        const varPayload: any = {
          price: variation.price,
          available_quantity: variation.available_quantity,
          attribute_combinations: []
        };

        // Copy all attribute combinations from the original variation
        if (variation.attribute_combinations && variation.attribute_combinations.length > 0) {
          varPayload.attribute_combinations = variation.attribute_combinations.map((attr: any) => ({
            id: attr.id,
            value_name: attr.value_name
          }));
          console.log(`Variation with combinations: ${varPayload.attribute_combinations.map((a: any) => `${a.id}=${a.value_name}`).join(', ')}`);
        }

        // Add picture IDs if they exist
        if (variation.picture_ids && variation.picture_ids.length > 0) {
          varPayload.picture_ids = variation.picture_ids;
        }

        // Add seller_custom_field if exists in variation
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

    // Add description
    if (description) {
      payload.description = description;
    }

    // Add seller_custom_field if applicable
    if (itemData.seller_custom_field) {
      payload.seller_custom_field = itemData.seller_custom_field;
    }

    console.log("Payload built:", JSON.stringify(payload, null, 2));

    // 4. Validate payload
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

      // Try to extract missing attributes list
      const missingAttrs = errors
        .filter((e: any) => 
          e.code === 'item.attribute.missing_conditional_required' || 
          e.code === 'missing.fashion_grid.grid_row_id.values' ||
          e.code === 'missing.fashion_grid.size.values'
        )
        .map((e: any) => e.message)
        .join("\n");
      
      if (errors.length > 0) {
        let errorMessage = "❌ Falha na validação do anúncio:\n\n";
        
        errors.forEach((err: any) => {
          if (err.code.includes('missing')) {
            errorMessage += `⚠️ Atributo obrigatório faltando: ${err.message}\n`;
          } else {
            errorMessage += `❌ ${err.message}\n`;
          }
        });
        
        errorMessage += "\n💡 Dica: Este anúncio possui atributos obrigatórios específicos da categoria que não puderam ser copiados automaticamente.";
        
        return new Response(
          JSON.stringify({ 
            error: errorMessage,
            missing_attributes_hint: missingAttrs,
            category_id: itemData.category_id,
            required_attributes: requiredAttributes,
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
