-- Add data_inicio and data_conclusao fields to ml_tokens table
ALTER TABLE public.ml_tokens 
ADD COLUMN data_inicio date,
ADD COLUMN data_conclusao date;