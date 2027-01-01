import { createClient } from 'jsr:@supabase/supabase-js@2';
import { completionEmail, offerEmail } from '../_shared/email.ts';

/**
 * Mails a certificate or offer letter that an admin already generated and stored (see
 * generateAndStoreDocument in queries/documents.ts). The client sends only ids — this
 * function reads the stored path itself. Emailing is independent of LMS access.
 */

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(/[\s,]+/)
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allow = ALLOWED_ORIGINS.length === 0
    ? '*'
    : ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    ...(ALLOWED_ORIGINS.length === 0 ? {} : { Vary: 'Origin' }),
  };
}

// In chunks: spreading a whole PDF into one call overflows the stack
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const FILENAMES: Record<string, string> = { offer_letter: 'Offer-Letter.pdf', cert: 'Certificate.pdf' };

interface Enrolment {
  offer_letter_path?: string | null;
  offer_start_on?: string | null;
  cert_path?: string | null;
  cert_start_on?: string | null;
  cert_end_on?: string | null;
  batches: { internship_role: string | null } | null;
}

Deno.serve(async (req) => {
  const corsHeaders = corsFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const apiKey = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('CREDENTIALS_FROM_EMAIL');
    const replyTo = Deno.env.get('CREDENTIALS_REPLY_TO');

    const missing = [!apiKey && 'RESEND_API_KEY', !from && 'CREDENTIALS_FROM_EMAIL'].filter(Boolean);
    if (missing.length > 0) {
      console.error('[send-document] missing secrets:', missing.join(', '));
      return json({ error: 'Email is not set up' }, 500);
    }

    const body = await req.json().catch(() => null);
    const { student_id, batch_id, doc_type } = body ?? {};
    if (!student_id || !batch_id || !FILENAMES[doc_type]) {
      return json({ error: 'Missing or invalid fields' }, 400);
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const callerClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller || !['admin', 'developer'].includes(caller.app_metadata?.role)) {
      return json({ error: 'Admin only' }, 403);
    }

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SECRET_SERVICE_ROLE_KEY')!,
    );

    const isOffer = doc_type === 'offer_letter';

    const { data: mapping, error: mappingError } = await adminClient
      .from('batch_student_mapping')
      .select(`${isOffer ? 'offer_letter_path, offer_start_on' : 'cert_path, cert_start_on, cert_end_on'}, batches(internship_role)`)
      .eq('student_id', student_id)
      .eq('batch_id', batch_id)
      .maybeSingle<Enrolment>();
    if (mappingError) throw mappingError;

    const path = (isOffer ? mapping?.offer_letter_path : mapping?.cert_path) ?? null;
    if (!path) return json({ error: 'This document has not been generated yet' }, 404);

    const { data: student, error: studentError } = await adminClient
      .from('students')
      .select('name, email, is_test, internship_role')
      .eq('id', student_id)
      .single();
    if (studentError || !student) return json({ error: 'Student not found' }, 404);
    if (caller.app_metadata?.role === 'developer' && !student.is_test) {
      return json({ error: 'Developers can only email test students' }, 403);
    }
    if (!student.email) return json({ error: 'No email on file for this student' }, 400);

    // The batch's role first, as on the PDF
    const role: string | null = mapping?.batches?.internship_role ?? student.internship_role;
    if (!role) return json({ error: 'Set the internship role for this batch first' }, 400);

    let mail;
    if (isOffer) {
      // Reporting manager: the batch's first tutor, in the order the batch page lists them
      const { data: tutors, error: tutorError } = await adminClient
        .from('tutor_batch_mapping')
        .select('assigned_at, tutors(name)')
        .eq('batch_id', batch_id)
        .returns<{ assigned_at: string; tutors: { name: string } }[]>();
      if (tutorError) throw tutorError;
      const manager = tutors
        .sort((a, b) => a.assigned_at.localeCompare(b.assigned_at) || a.tutors.name.localeCompare(b.tutors.name))[0]?.tutors.name;
      if (!manager) return json({ error: 'Assign a tutor to this batch first' }, 400);
      mail = offerEmail({ name: student.name, role, startOn: mapping?.offer_start_on ?? null, manager });
    } else {
      mail = completionEmail({ name: student.name, role, startOn: mapping?.cert_start_on ?? null, endOn: mapping?.cert_end_on ?? null });
    }

    const { data: file, error: downloadError } = await adminClient.storage.from('documents').download(path);
    if (downloadError || !file) return json({ error: 'The document is missing from storage' }, 404);
    const pdfBase64 = toBase64(new Uint8Array(await file.arrayBuffer()));

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [student.email],
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...mail,
        attachments: [{ filename: FILENAMES[doc_type], content: pdfBase64 }],
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('[send-document] resend failed', response.status, detail);
      const reason = response.status === 429
        ? 'Email service is rate limiting — try again shortly'
        : 'Email service refused the message';
      return json({ error: reason }, response.status === 429 ? 429 : 502);
    }

    return json({ sent: true });
  } catch (err) {
    console.error('[send-document]', err);
    return json({ error: 'Could not send the email, try again' }, 500);
  }
});
