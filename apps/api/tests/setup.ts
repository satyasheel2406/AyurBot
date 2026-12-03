process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-test-secret-123";
process.env.WA_APP_SECRET = "appsecret";
process.env.WA_VERIFY_TOKEN = "verify-me";
process.env.ADMIN_ORIGIN = "http://localhost:3000";
delete process.env.WA_ACCESS_TOKEN;
delete process.env.WA_UPDATE_TEMPLATE;
