'use client';

import { useState } from 'react';

/** Password field with the prototype's Show / Hide toggle inside the input (B-01, B-02). */
export function PasswordInput({
  id,
  name,
  autoComplete,
  minLength,
  describedBy,
  show,
  hide,
}: {
  id: string;
  name: string;
  autoComplete: string;
  minLength?: number;
  describedBy?: string;
  show: string;
  hide: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-input">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        minLength={minLength}
        required
        dir="ltr"
        aria-describedby={describedBy}
      />
      <button
        type="button"
        className="password-toggle"
        aria-controls={id}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? hide : show}
      </button>
    </div>
  );
}
