import { NextRequest, NextResponse } from 'next/server';
import { getCatalog, isCatalogConfigured } from '@/lib/catalog';

export type { ApiProduct, CatalogProduct } from '@/lib/catalog';

export async function GET(req: NextRequest) {
  if (!isCatalogConfigured()) {
    return NextResponse.json({ error: 'API token not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(req.url);
  const stockMode = searchParams.get('stockMode') ?? '1';

  try {
    const products = await getCatalog(stockMode);

    return NextResponse.json({ products, total: products.length, hasMore: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upstream error' },
      { status: 502 },
    );
  }
}
