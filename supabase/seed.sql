-- ============================================================================
-- Optional Starter Seed Data for JM Fashion Clothing (Gurugram)
-- Run this after 001_initial_schema.sql if you want sample wholesale-lot items
-- ============================================================================

with p1 as (
  insert into public.products (sku, name, slug, gender, category, fabric, color, description, selling_price, mrp, is_published, is_featured_3d, featured_order, badge_label, images)
  values (
    'JM-101',
    'Indigo Chambray Slim Casual Shirt',
    'indigo-chambray-slim-casual-shirt',
    'men',
    'Shirts',
    'Pure Cotton',
    'Indigo Blue',
    'Fresh wholesale godown lot. Soft washed cotton chambray ideal for daily office & casual wear in Gurugram.',
    449,
    899,
    true,
    true,
    1,
    'Fresh Lot',
    array['/images/products/mens-indigo-shirt.svg']
  )
  on conflict (sku) do nothing
  returning id
)
insert into public.product_variants (product_id, size_label, stock_qty)
select id, size_label, qty from p1
cross join (values ('M', 1), ('L', 2), ('XL', 1)) as v(size_label, qty);

with p2 as (
  insert into public.products (sku, name, slug, gender, category, fabric, color, description, selling_price, mrp, is_published, is_featured_3d, featured_order, badge_label, images)
  values (
    'JM-102',
    'Mustard Floral Straight Cotton Kurti',
    'mustard-floral-straight-cotton-kurti',
    'women',
    'Kurtis',
    'Pure Cotton',
    'Mustard Yellow',
    'Breathable pure cotton kurti with neat neckline threadwork. Single-lot assorted pieces—grab your size fast.',
    399,
    799,
    true,
    true,
    2,
    'Value Pick',
    array['/images/products/womens-mustard-kurti.svg']
  )
  on conflict (sku) do nothing
  returning id
)
insert into public.product_variants (product_id, size_label, stock_qty)
select id, size_label, qty from p2
cross join (values ('S', 1), ('L', 1)) as v(size_label, qty);

with p3 as (
  insert into public.products (sku, name, slug, gender, category, fabric, color, description, selling_price, mrp, is_published, is_featured_3d, featured_order, badge_label, images)
  values (
    'JM-103',
    'Classic Mid-Wash Stretch Denim Jeans',
    'classic-mid-wash-stretch-denim-jeans',
    'men',
    'Jeans',
    'Stretch Denim',
    'Mid Indigo',
    'Comfortable everyday mid-wash denim with slight stretch. Assorted godown lot sizes.',
    599,
    1199,
    true,
    true,
    3,
    'Best Seller',
    array['/images/products/mens-denim-jeans.svg']
  )
  on conflict (sku) do nothing
  returning id
)
insert into public.product_variants (product_id, size_label, stock_qty)
select id, size_label, qty from p3
cross join (values ('30', 2), ('32', 1), ('34', 2)) as v(size_label, qty);

with p4 as (
  insert into public.products (sku, name, slug, gender, category, fabric, color, description, selling_price, mrp, is_published, is_featured_3d, featured_order, badge_label, images)
  values (
    'JM-104',
    'Maroon Festive Cotton 3-Piece Suit Set',
    'maroon-festive-cotton-3-piece-suit-set',
    'women',
    'Suit Sets',
    'Cotton Blend',
    'Deep Maroon',
    'Ready-to-wear kurta, trouser & printed dupatta set at factory-direct pricing.',
    799,
    1499,
    true,
    true,
    4,
    'Only 2 Sizes',
    array['/images/products/womens-maroon-suit.svg']
  )
  on conflict (sku) do nothing
  returning id
)
insert into public.product_variants (product_id, size_label, stock_qty)
select id, size_label, qty from p4
cross join (values ('M', 1), ('XL', 1)) as v(size_label, qty);
