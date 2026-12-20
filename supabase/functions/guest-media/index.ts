import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

// Signs and checks guest photo files. Guests have no account, so the server key acts for them, and every
// request starts with a database function that checks the guest's secret. The browser never names a path.

const BUCKET = 'event-photo';
const FILES = ['original', 'thumbnail'] as const;
const PAGE_SIZE = 30;
const VIEW_LINK_SECONDS = 60 * 60;
const JPEG_START = [0xff, 0xd8, 0xff];

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface Server {
  url: string;
  key: string;
  client: SupabaseClient;
}

interface Upload {
  storage_folder: string;
  status: 'reserved' | 'uploaded' | 'deleting';
}

/** An expected failure, with the stable code the app reads. */
class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function connect(): Server {
  const url = Deno.env.get('SUPABASE_URL');
  const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
  if (!url || !key) {
    throw new Error('The server URL or key is missing.');
  }
  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  return { url, key, client: createClient(url, key, options) };
}

/** Calls a database function. Its business errors keep their HTTP status and code. */
async function callDatabase<T>(server: Server, name: string, parameters: object): Promise<T> {
  const { data, error, status } = await server.client.rpc(name, parameters);
  if (!error) {
    return data as T;
  }
  if (error.code.startsWith('PT')) {
    throw new RequestError(status, error.details, error.message);
  }
  // Class 22 is an invalid value and class 23 a broken constraint.
  if (/^2[23]/.test(error.code)) {
    throw new RequestError(400, 'INVALID_INPUT', 'The request is not valid.');
  }
  throw new Error(`${name} failed with ${error.code}`);
}

/** A one-time upload link, or null when the file already arrived and only the confirmation is missing. */
async function signUpload(server: Server, path: string) {
  // Without `upsert`, the link cannot replace a file that was already checked.
  const { data, error } = await server.client.storage.from(BUCKET).createSignedUploadUrl(path);
  if (data) {
    return { path, token: data.token };
  }
  if ((await readFileStart(server, path)) !== null) {
    return null;
  }
  throw new Error(`Signing an upload failed: ${error.message}`);
}

async function readFileStart(server: Server, path: string) {
  const response = await fetch(`${server.url}/storage/v1/object/${BUCKET}/${path}`, {
    headers: {
      apikey: server.key,
      Authorization: `Bearer ${server.key}`,
      Range: `bytes=0-${JPEG_START.length - 1}`,
    },
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (response.status === 400 || response.status === 404) {
    return null;
  }
  const size = Number(response.headers.get('content-range')?.split('/')[1]);
  if (response.status !== 206 || !Number.isInteger(size)) {
    throw new Error(`Reading a file failed with ${response.status}`);
  }
  return { size, isJpeg: JPEG_START.every((byte, index) => bytes[index] === byte) };
}

async function reserve(server: Server, input: Record<string, unknown>) {
  const [upload] = await callDatabase<Upload[]>(server, 'reserve_upload', {
    guest_token: input.guest_token,
    media_id: input.media_id,
    media_source: input.source,
    media_filter: input.photo_filter,
    media_mime_type: input.mime_type,
    media_size_bytes: input.size_bytes,
    media_thumbnail_size_bytes: input.thumbnail_size_bytes,
  });
  if (upload.status === 'uploaded') {
    return { status: upload.status };
  }
  const [original, thumbnail] = await Promise.all(
    FILES.map((file) => signUpload(server, `${upload.storage_folder}/${file}`)),
  );
  return { status: upload.status, original, thumbnail };
}

async function confirm(server: Server, input: Record<string, unknown>) {
  const guest = { guest_token: input.guest_token, media_id: input.media_id };
  const [upload] = await callDatabase<Upload[]>(server, 'find_guest_upload', guest);
  if (upload.status === 'reserved') {
    const [original, thumbnail] = await Promise.all(
      FILES.map((file) => readFileStart(server, `${upload.storage_folder}/${file}`)),
    );
    if (!original || !thumbnail) {
      throw new RequestError(409, 'FILES_MISSING', 'Upload both files first.');
    }
    upload.status = await callDatabase(server, 'confirm_upload', {
      ...guest,
      files_are_valid: original.isJpeg && thumbnail.isJpeg,
      actual_size_bytes: original.size,
      actual_thumbnail_size_bytes: thumbnail.size,
    });
  }
  if (upload.status !== 'uploaded') {
    throw new RequestError(422, 'FILE_REJECTED', 'This file is not an accepted photo.');
  }
  return { status: upload.status };
}

async function list(server: Server, input: Record<string, unknown>) {
  // One extra row shows whether another page exists.
  const rows = await callDatabase<
    { id: string; kind: string; storage_folder: string; uploaded_at: string }[]
  >(server, 'list_guest_media', {
    guest_token: input.guest_token,
    page_limit: PAGE_SIZE + 1,
    before_media_id: input.before_media_id ?? null,
  });
  const page = rows.slice(0, PAGE_SIZE);
  const paths = page.flatMap((row) => FILES.map((file) => `${row.storage_folder}/${file}`));
  const links = new Map<string, string>();
  if (paths.length) {
    const { data, error } = await server.client.storage
      .from(BUCKET)
      .createSignedUrls(paths, VIEW_LINK_SECONDS);
    if (error) {
      throw new Error(`Signing links failed: ${error.message}`);
    }
    for (const link of data) {
      if (link.path && link.signedUrl) {
        // The server's own address is not reachable from a browser, so only the path is returned.
        links.set(link.path, link.signedUrl.replace(server.url, ''));
      }
    }
  }
  return {
    media: page.map((row) => ({
      id: row.id,
      kind: row.kind,
      uploaded_at: row.uploaded_at,
      original: links.get(`${row.storage_folder}/original`) ?? null,
      thumbnail: links.get(`${row.storage_folder}/thumbnail`) ?? null,
    })),
    has_more: rows.length > PAGE_SIZE,
  };
}

const ACTIONS = { reserve, confirm, list };

function respond(status: number, body: object): Response {
  return Response.json(body, { status, headers: { ...corsHeaders, 'Cache-Control': 'no-store' } });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  try {
    if (request.method !== 'POST') {
      throw new RequestError(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    }
    const input = await request.json().catch(() => null);
    if (
      typeof input !== 'object' ||
      input === null ||
      typeof input.guest_token !== 'string' ||
      !Object.hasOwn(ACTIONS, input.action)
    ) {
      throw new RequestError(400, 'INVALID_INPUT', 'The request is not valid.');
    }
    return respond(200, await ACTIONS[input.action as keyof typeof ACTIONS](connect(), input));
  } catch (error) {
    if (error instanceof RequestError) {
      return respond(error.status, { code: error.code, message: error.message });
    }
    // Messages name the failed step only. They never include the guest's secret.
    console.error(error instanceof Error ? error.message : 'Unknown error');
    return respond(500, { code: 'SERVER_ERROR', message: 'Photos are unavailable right now.' });
  }
});
