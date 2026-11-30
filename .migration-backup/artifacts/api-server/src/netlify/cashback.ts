import serverless from "serverless-http";

type NetlifyContext = { ip?: string; requestId?: string };
type LambdaResponse = {
  statusCode: number;
  headers?: Record<string, string | number | boolean>;
  cookies?: string[];
  body: string;
  isBase64Encoded?: boolean;
};

let application: Promise<serverless.Handler> | undefined;

function getApplication(): Promise<serverless.Handler> {
  if (!application) {
    application = import("../app").then(({ default: app }) =>
      serverless(app, {
        binary: ["image/*", "application/pdf", "application/octet-stream",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      }),
    ).catch((error) => {
      application = undefined;
      throw error;
    });
  }
  return application;
}

/**
 * Netlify's Request/Response function API initializes Blobs for each invocation.
 * Adapt Express without starting an HTTP listener or losing binary data/cookies.
 */
export default async function cashback(request: Request, context: NetlifyContext): Promise<Response> {
  process.env.NODE_ENV ??= "production";
  process.env.CASHBACK_RUNTIME = "netlify";
  process.env.APP_STORAGE_DRIVER = "netlify-blobs";

  const databaseKey = process.env.NODE_ENV === "production"
    ? "NEON_DATABASE_URL" : "NEON_DEV_DATABASE_URL";
  if (!process.env[databaseKey]) {
    return Response.json(
      { error: "BACKEND_NOT_CONFIGURED", required: [databaseKey] },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  // Handle both the public rewrite and direct function invocations.
  const path = url.pathname.replace(/^\/\.netlify\/functions\/cashback(?=\/|$)/, "/api");
  const body = Buffer.from(await request.arrayBuffer());
  try {
    const handle = await getApplication();
    const result = await handle({
      version: "2.0",
      rawPath: path,
      rawQueryString: url.search.slice(1),
      headers: Object.fromEntries(request.headers.entries()),
      body: body.toString("base64"),
      isBase64Encoded: true,
      requestContext: {
        requestId: context.requestId,
        http: { method: request.method, path, sourceIp: context.ip ?? "" },
      },
    }, { callbackWaitsForEmptyEventLoop: false }) as LambdaResponse;

    const headers = new Headers();
    for (const [key, value] of Object.entries(result.headers ?? {})) {
      if (!["connection", "transfer-encoding"].includes(key.toLowerCase())) {
        headers.set(key, String(value));
      }
    }
    for (const cookie of result.cookies ?? []) headers.append("Set-Cookie", cookie);
    headers.set("Cache-Control", "no-store");
    const responseBody = request.method === "HEAD" || [204, 304].includes(result.statusCode)
      ? null
      : new Uint8Array(Buffer.from(result.body ?? "", result.isBase64Encoded ? "base64" : "utf8"));
    return new Response(responseBody, { status: result.statusCode, headers });
  } catch {
    // Do not include database connection strings or internal error messages.
    process.stderr.write(JSON.stringify({
      level: "error", message: "Netlify API invocation failed", requestId: context.requestId,
    }) + "\n");
    return Response.json({ error: "BACKEND_UNAVAILABLE" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
