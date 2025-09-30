-- Create table to store Mercado Livre OAuth tokens
CREATE TABLE public.ml_tokens (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.ml_tokens ENABLE ROW LEVEL SECURITY;

-- Create policy to allow public read/write (since we're not using user authentication)
CREATE POLICY "Allow public access" 
ON public.ml_tokens 
FOR ALL 
USING (true)
WITH CHECK (true);

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_ml_tokens_updated_at
BEFORE UPDATE ON public.ml_tokens
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();