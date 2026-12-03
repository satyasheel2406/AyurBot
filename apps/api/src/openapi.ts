const p = (summary: string, extra: object = {}) => ({ summary, security: [{ cookieAuth: [] }, { bearerAuth: [] }], responses: { 200: { description: "OK" }, 401: { description: "Not authenticated" }, 403: { description: "Forbidden" } }, ...extra });
export const openapi = {
  openapi: "3.0.3", info: { title: "Ayurvedic Book Store API", version: "1.0.0", description: "Responses: { ok, data, meta? } or { ok:false, error:{code,message} }" },
  components: { securitySchemes: { cookieAuth: { type: "apiKey", in: "cookie", name: "ayu_token" }, bearerAuth: { type: "http", scheme: "bearer" } } },
  paths: {
    "/api/auth/login": { post: { summary: "Admin login (sets httpOnly cookie)", responses: { 200: { description: "OK" }, 401: { description: "Bad credentials" } } } },
    "/api/auth/me": { get: p("Current user") }, "/api/auth/logout": { post: { summary: "Logout" } }, "/api/auth/users": { post: p("Create admin/staff (admin only)") },
    "/api/books": { get: p("List books (search, year, page, limit)"), post: p("Create book") },
    "/api/books/{id}": { get: p("Get book"), put: p("Update book"), delete: p("Delete book") },
    "/api/books/{id}/cover": { post: p("Upload cover (multipart field 'cover')") },
    "/api/packages": { get: p("List combo packages"), post: p("Create package") }, "/api/packages/{id}": { put: p("Update"), delete: p("Delete") },
    "/api/customers": { get: p("List customers with order counts") }, "/api/customers/{id}": { get: p("Customer + orders") }, "/api/carts/{customerId}": { get: p("Priced cart") },
    "/api/orders": { get: p("List orders (search, status, paymentStatus, page)") }, "/api/orders/{id}": { get: p("Order detail, history, payments") },
    "/api/orders/{id}/availability": { patch: p("Confirm availability / revise items & prices (price edits: admin only)") },
    "/api/orders/{id}/customer-accepted": { post: p("Mark customer acceptance (sends QR)") }, "/api/orders/{id}/processing": { post: p("Mark processing") },
    "/api/orders/{id}/dispatch": { post: p("Dispatch with courier/tracking") }, "/api/orders/{id}/deliver": { post: p("Mark delivered") },
    "/api/orders/{id}/cancel": { post: p("Cancel") }, "/api/orders/{id}/refund": { post: p("Record refund (admin only)") },
    "/api/payments": { get: p("List payments") }, "/api/payments/summary": { get: p("Verified totals") }, "/api/payments/{id}/screenshot": { get: p("Private screenshot") },
    "/api/payments/{id}/verify": { post: p("Verify payment (admin only, body {confirm:true})") }, "/api/payments/{id}/reject": { post: p("Reject payment (admin only, body {confirm:true, reason})") },
    "/api/dashboard": { get: p("Overview stats") }, "/api/settings": { get: p("Get settings"), put: p("Update settings (admin only)") },
    "/api/settings/qr": { post: p("Upload UPI QR (multipart field 'qr')") }, "/api/settings/whatsapp-status": { get: p("Which WhatsApp env vars are configured") },
    "/webhooks/whatsapp": { get: { summary: "Meta webhook verification" }, post: { summary: "Meta webhook events (X-Hub-Signature-256 required)" } },
  },
};
