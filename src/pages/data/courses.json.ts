import { getCatalogue } from '../../lib/peppi/catalogue';

export async function GET() {
  return Response.json(await getCatalogue());
}
