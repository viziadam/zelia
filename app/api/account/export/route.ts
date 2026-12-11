import { NextResponse } from 'next/server';
import { exportCustomerData } from '@/server/account/customer';
import { getCurrentCustomer } from '@/server/customer-auth';

// Personal data: never cached, only for the signed-in customer, only their own.
export const dynamic = 'force-dynamic';

export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) return new NextResponse(null, { status: 401 });
  const data = await exportCustomerData(customer.id);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="my-data.json"',
      'Cache-Control': 'no-store',
    },
  });
}
