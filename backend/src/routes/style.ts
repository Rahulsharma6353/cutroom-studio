import { describeStyle, startReferenceStyle } from '../lib/style';
import { validId } from '../lib/storage';

/** A style from a description: { description, baseId? } → { style }. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { description?: string; baseId?: string } | null;
  const description = body?.description?.trim();
  if (!description) return Response.json({ error: 'Describe the style you want.' }, { status: 400 });
  return Response.json({ style: await describeStyle(description.slice(0, 1200), body?.baseId) });
}

/** A style from an uploaded reference video: { id, name?, baseId? } → a job whose result is { style, metrics, read }. */
export async function REFERENCE(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: string; name?: string; baseId?: string } | null;
  if (!body?.id || !validId(body.id)) return Response.json({ error: 'Upload the reference video first.' }, { status: 400 });
  try {
    const job = await startReferenceStyle(body.id, body.name ?? '', body.baseId);
    return Response.json({ jobId: job.id, steps: job.steps }, { status: 202 });
  } catch {
    return Response.json({ error: 'That upload wasn’t found. Upload it again.' }, { status: 404 });
  }
}
