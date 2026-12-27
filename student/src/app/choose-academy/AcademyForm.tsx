'use client';

import type { ReactNode } from 'react';

export default function AcademyForm({chooseAction, children}: {
  chooseAction: (form: FormData) => Promise<void>;
  children: ReactNode;
}) {
  return <form action={async form => {
    await chooseAction(form);
    // Load a fresh shell after the browser has applied the HttpOnly cookie.
    // A cached dashboard redirect can otherwise send us back to the chooser.
    window.location.replace('/dashboard');
  }} className="w-full max-w-md space-y-5 rounded-3xl bg-white p-8 text-deep shadow-xl">
    {children}
  </form>;
}
