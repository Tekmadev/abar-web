/**
 * The team access form's field and result states, shared by the form (client) and the server
 * action. Types and plain constants only.
 */

/** How long one entry of the code lasts on a device. */
export const TEAM_ACCESS_DAYS = 30;

/** Name of the code field. */
export const TEAM_ACCESS_FIELD = 'code';

/** The longest code the server reads (the variable allows up to 200 characters). */
export const TEAM_ACCESS_CODE_MAX = 200;

/**
 * What the form shows after it is sent. A right code never comes back: the action sets the
 * cookie and goes to the home page.
 * - `idle`: nothing sent yet.
 * - `empty`: the code field was empty.
 * - `wrong`: not the code.
 * - `rate_limited`: too many tries from this address or on this server; nothing was checked.
 * - `off`: team access is not set up on this site.
 * - `error`: something failed on the server.
 */
export interface TeamAccessFormState {
  status: 'idle' | 'empty' | 'wrong' | 'rate_limited' | 'off' | 'error';
}

export const TEAM_ACCESS_IDLE: TeamAccessFormState = { status: 'idle' };
