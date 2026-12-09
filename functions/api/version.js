export async function onRequestGet(context) {
  // Cloudflare Pages provides these at runtime.
  // https://developers.cloudflare.com/pages/platform/build-configuration/#environment-variables
  const env = context?.env || {};
  const commit = env.CF_PAGES_COMMIT_SHA || null;
  const branch = env.CF_PAGES_BRANCH || null;
  const deployedAt = new Date().toISOString();

  return new Response(
    JSON.stringify(
      {
        ok: true,
        service: 'pages-version',
        commit,
        branch,
        deployedAt,
      },
      null,
      2
    ),
    {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        // Don't cache version endpoint; we want truth.
        'cache-control': 'no-store',
      },
    }
  );
}
