// Preloaded by `npm test`: whatever the shell holds, no test can reach AWS. Silent Mode lets account mail (sign-up, password reset) through, so
// the mail client itself is pointed at an address nothing listens on, with credentials that are not real.
process.env.AWS_ENDPOINT_URL_SES = "http://127.0.0.1:1";
process.env.AWS_ENDPOINT_URL = "http://127.0.0.1:1";
process.env.AWS_ACCESS_KEY_ID = "test";
process.env.AWS_SECRET_ACCESS_KEY = "test";
delete process.env.AWS_SESSION_TOKEN;
delete process.env.AWS_PROFILE;
