import type { Product } from "@/lib/types";

export function getTotalStock(product: Product): number {
  return product.variants.reduce((sum, v) => sum + Math.max(0, v.stock_qty), 0);
}

export function getInStockVariants(product: Product) {
  return product.variants.filter((v) => v.stock_qty > 0);
}
