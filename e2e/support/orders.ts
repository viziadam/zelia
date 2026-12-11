import { randomUUID } from 'node:crypto';
import { db } from './admin-users';

export type SeedOrderOptions = {
  method: 'COD' | 'CARD';
  status: string;
  paymentStatus: string;
  trackingNumber?: string;
};

/** Inserts an order straight into the database (checkout itself is covered by its own tests). */
export async function seedOrder(run: string, tag: string, opts: SeedOrderOptions) {
  const id = randomUUID();
  const res = await db.query<{ number: number }>(
    `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty", "shipCity",
       "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "shippingBani", "totalBani", "paymentMethod", "paymentStatus",
       "stripePaymentIntentId", "shippingMethodCode", "shippingMethodName", "trackingNumber", carrier, "termsAcceptedAt", "updatedAt")
     VALUES ($1, $2, $3, 'ro', $4, '+40721000111', 'Ana', $5, 'Cluj', 'Cluj-Napoca', 'Strada Test 1', '400114',
       'HU_SUBJECT_EXEMPT', 18000, 2000, 20000, $6, $7, $8, 'courier', 'Curier', $9, $10, now(), now())
     RETURNING number`,
    [
      id,
      `e2e-${run}-${tag}`,
      opts.status,
      `ord-${run}-${tag}@example.ro`,
      `Popa${run}${tag}`,
      opts.method,
      opts.paymentStatus,
      opts.method === 'CARD' ? `pi_mock_${id}` : null,
      opts.trackingNumber ?? null,
      opts.trackingNumber ? 'FAN Courier' : null,
    ],
  );
  await db.query(
    `INSERT INTO "OrderItem" (id, "orderId", sku, name, quantity, "unitPriceBani", "lineTotalBani")
     VALUES ($1, $2, 'E2E-SKU', 'Geantă de test', 1, 18000, 18000)`,
    [randomUUID(), id],
  );
  return { id, number: res.rows[0]!.number };
}
