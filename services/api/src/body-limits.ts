/** Upper bound for JSON command bodies before schema validation. */
export const MAX_JSON_BODY_BYTES = 256 * 1024;

/** Upper bound for signed provider callback payloads. */
export const MAX_PROVIDER_CALLBACK_BODY_BYTES = 64 * 1024;

/** Upper bound for binary artifact upload bodies. */
export const MAX_ARTIFACT_UPLOAD_BYTES = 100 * 1024 * 1024;
