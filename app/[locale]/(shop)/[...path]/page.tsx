import { notFound } from 'next/navigation';

// Category pages resolve here from S1.1 on; until then every unknown path is a 404 inside the shop shell.
export default function CatchAll() {
  notFound();
}
