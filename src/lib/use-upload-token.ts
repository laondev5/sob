"use client";

import { useEffect, useState } from "react";

const TOKEN_KEY = "sob.apply.token.v1";

/**
 * Uploads are reserved before the bytes move, and the reservation is owned by
 * this token so a stranger cannot claim a file out of someone's pending slot.
 * It is not a credential: a signed-in uploader is owned by their session and the
 * token only has to be present, stable, and theirs.
 *
 * Generated in an effect rather than during render so the first paint is
 * identical on the server and the client.
 */
export function useUploadToken() {
  const [token, setToken] = useState("");
  useEffect(() => {
    let existing = "";
    try {
      existing = localStorage.getItem(TOKEN_KEY) ?? "";
    } catch {
      existing = "";
    }
    if (!existing) {
      existing = (crypto.randomUUID?.() ?? String(Math.random()).slice(2)).replace(/-/g, "").slice(0, 32);
      try {
        localStorage.setItem(TOKEN_KEY, existing);
      } catch {
        /* Private mode: the upload still works, it just cannot be resumed later. */
      }
    }
    setToken(existing);
  }, []);
  return token;
}

/** A per-form key that survives a reload, so a retried submit is not a second record. */
export function useIdempotencyKey(scope: string) {
  const [key, setKey] = useState("");
  useEffect(() => {
    const storageKey = `sob.idem.${scope}`;
    let existing = "";
    try {
      existing = sessionStorage.getItem(storageKey) ?? "";
    } catch {
      existing = "";
    }
    if (!existing) {
      existing = (crypto.randomUUID?.() ?? String(Math.random()).slice(2)).replace(/-/g, "").slice(0, 40);
      try {
        sessionStorage.setItem(storageKey, existing);
      } catch {
        /* Without storage there is no retry to dedupe, which is the safe direction. */
      }
    }
    setKey(existing);
  }, [scope]);
  return key;
}
