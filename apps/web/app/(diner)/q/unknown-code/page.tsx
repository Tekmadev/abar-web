import { notFound } from 'next/navigation';

/**
 * Where `/q/<code>` sends a code that is not in use: a route handler cannot draw the not-found
 * page itself, so it redirects here, and this page answers 404 with that page.
 */
export default function UnknownCode() {
  notFound();
}
