-- Pawvia Arabic Terminology & Glossary Fixes (Idempotent)
-- Updates seeded Arabic names and descriptions per docs/AR_GLOSSARY.md.

UPDATE public.products
SET
  name_ar = 'معطف قطيفة بقبعة مع هارنس (حزام صدري)',
  description_ar = 'منتج تجريبي — معطف قطيفة فائق النعومة بلون الكراميل مع قبعة دافئة وهارنس (حزام صدري) مدمج للكلاب.'
WHERE slug = 'teddy-plush-hooded-harness-coat';

UPDATE public.products
SET
  name_ar = 'طوق ناعم بميدالية بصمة الكف',
  description_ar = 'منتج تجريبي — طوق يومي مبطن وناعم مع حلقات معدنية ذهبية وميدالية بصمة الكف المميزة.'
WHERE slug = 'paw-tag-soft-collar';

UPDATE public.products
SET
  name_ar = 'طقم هارنس (حزام صدري) ومقود قابل للتعديل',
  description_ar = 'منتج تجريبي — هارنس (حزام صدري) مبطن يسمح بالتهوية مع مقود متطابق بطول 1.5 متر ومقبض مريح.'
WHERE slug = 'adjustable-harness-leash-set';
