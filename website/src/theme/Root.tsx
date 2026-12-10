import type { ReactNode } from 'react';

import ContactWidget from '../components/ContactWidget';

export default function Root({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ContactWidget />
    </>
  );
}
