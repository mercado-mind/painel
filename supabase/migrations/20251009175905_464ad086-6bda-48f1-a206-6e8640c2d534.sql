-- Ensure pgcrypto extension is enabled
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;

-- Drop and recreate encrypt_token function with explicit schema reference
DROP FUNCTION IF EXISTS public.encrypt_token(text, text);
CREATE OR REPLACE FUNCTION public.encrypt_token(token text, encryption_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
BEGIN
  IF token IS NULL OR token = '' THEN
    RETURN NULL;
  END IF;
  IF encryption_key IS NULL OR encryption_key = '' THEN
    RAISE EXCEPTION 'Encryption key cannot be empty';
  END IF;
  RETURN encode(
    extensions.pgp_sym_encrypt(token, encryption_key),
    'base64'
  );
END;
$$;

-- Drop and recreate decrypt_token function with explicit schema reference
DROP FUNCTION IF EXISTS public.decrypt_token(text, text);
CREATE OR REPLACE FUNCTION public.decrypt_token(encrypted_token text, encryption_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
BEGIN
  IF encrypted_token IS NULL OR encrypted_token = '' THEN
    RETURN NULL;
  END IF;
  IF encryption_key IS NULL OR encryption_key = '' THEN
    RAISE EXCEPTION 'Encryption key cannot be empty';
  END IF;
  RETURN extensions.pgp_sym_decrypt(
    decode(encrypted_token, 'base64'),
    encryption_key
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE EXCEPTION 'Failed to decrypt token: %', SQLERRM;
END;
$$;