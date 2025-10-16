import { google } from "npm:googleapis@126.0.1";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('Starting Google Sheets export...');
    
    const { data } = await req.json();
    
    if (!data || !Array.isArray(data)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid data format. Expected array.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get service account credentials from environment
    const serviceAccountJson = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON');
    if (!serviceAccountJson) {
      console.error('GOOGLE_SERVICE_ACCOUNT_JSON not found');
      return new Response(
        JSON.stringify({ success: false, error: 'Service account credentials not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const credentials = JSON.parse(serviceAccountJson);
    console.log('Service account credentials loaded');

    // Authenticate with Google
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive.file',
      ],
    });

    const authClient = await auth.getClient();
    const sheets = google.sheets({ version: 'v4', auth: authClient });
    const drive = google.drive({ version: 'v3', auth: authClient });

    console.log('Creating new spreadsheet...');

    // Create a new spreadsheet
    const createResponse = await sheets.spreadsheets.create({
      requestBody: {
        properties: {
          title: `Precificação - ${new Date().toLocaleDateString('pt-BR')}`,
        },
      },
    });

    const spreadsheetId = createResponse.data.spreadsheetId;
    console.log('Spreadsheet created:', spreadsheetId);

    // Move spreadsheet to specific folder
    const folderId = '19m4x_VgLFNsij2j3BqLIO74mkqvniMBd';
    console.log('Moving spreadsheet to folder:', folderId);

    await drive.files.update({
      fileId: spreadsheetId!,
      addParents: folderId,
      fields: 'id, parents',
    });

    console.log('Writing data to spreadsheet...');

    // Write data to spreadsheet starting at A1
    await sheets.spreadsheets.values.update({
      spreadsheetId: spreadsheetId!,
      range: 'A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: data,
      },
    });

    console.log('Data written successfully');

    // Make the spreadsheet publicly accessible (anyone with link can view)
    await drive.permissions.create({
      fileId: spreadsheetId!,
      requestBody: {
        role: 'reader',
        type: 'anyone',
      },
    });

    console.log('Spreadsheet made public');

    const spreadsheetLink = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

    return new Response(
      JSON.stringify({
        success: true,
        spreadsheet_link: spreadsheetLink,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in export-google-sheets:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || 'Unknown error occurred',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
