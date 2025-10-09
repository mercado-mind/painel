-- Enable pgcrypto extension for encryption
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Function to encrypt tokens with a provided key
CREATE OR REPLACE FUNCTION encrypt_token(token TEXT, encryption_key TEXT)
RETURNS TEXT AS $$
BEGIN
  IF token IS NULL OR token = '' THEN
    RETURN NULL;
  END IF;
  IF encryption_key IS NULL OR encryption_key = '' THEN
    RAISE EXCEPTION 'Encryption key cannot be empty';
  END IF;
  RETURN encode(
    pgp_sym_encrypt(token, encryption_key),
    'base64'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to decrypt tokens with a provided key
CREATE OR REPLACE FUNCTION decrypt_token(encrypted_token TEXT, encryption_key TEXT)
RETURNS TEXT AS $$
BEGIN
  IF encrypted_token IS NULL OR encrypted_token = '' THEN
    RETURN NULL;
  END IF;
  IF encryption_key IS NULL OR encryption_key = '' THEN
    RAISE EXCEPTION 'Encryption key cannot be empty';
  END IF;
  RETURN pgp_sym_decrypt(
    decode(encrypted_token, 'base64'),
    encryption_key
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE EXCEPTION 'Failed to decrypt token: %', SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Migrate existing tokens to encrypted format
DO $$ 
DECLARE
  encryption_key TEXT := 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';
  rec RECORD;
BEGIN
  FOR rec IN SELECT id, access_token, refresh_token FROM ml_tokens
  LOOP
    UPDATE ml_tokens 
    SET 
      access_token = encode(pgp_sym_encrypt(rec.access_token, encryption_key), 'base64'),
      refresh_token = encode(pgp_sym_encrypt(rec.refresh_token, encryption_key), 'base64')
    WHERE id = rec.id;
  END LOOP;
END $$;