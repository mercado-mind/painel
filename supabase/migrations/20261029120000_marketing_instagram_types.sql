-- Tipo de publicação do Instagram (FEED/REELS/STORY) para os cards por formato.
alter table public.marketing_instagram_posts add column if not exists media_product_type text;
