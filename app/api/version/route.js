// Verzia práve nasadenej aplikácie (commit na Verceli). UpdateChecker ju porovná
// s verziou, ktorú má otvorený telefón, a starú verziu obnoví.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { version: process.env.VERCEL_GIT_COMMIT_SHA || 'dev' },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
