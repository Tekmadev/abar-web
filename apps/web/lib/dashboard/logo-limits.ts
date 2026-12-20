/** The longest side of the picture the browser sends: plenty for the 256 pixels that are kept. */
export const LOGO_UPLOAD_SIDE = 512;
/** A picture smaller than this on its longest side looks blurred as a logo. */
export const LOGO_MIN_SIDE = 128;
/** What a server action takes in one request is 1 MB; the picture gets most of it. */
export const LOGO_MAX_BYTES = 900_000;
