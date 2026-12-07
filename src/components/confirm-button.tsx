"use client";

import type { ButtonHTMLAttributes } from "react";

/** A submit button that asks "are you sure?" first, for Studio actions that are hard to undo (audit CK-30). */
export function ConfirmButton({ message, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { message: string }) {
  return <button type="submit" {...props} onClick={(event) => { if (!window.confirm(message)) event.preventDefault(); }} />;
}
