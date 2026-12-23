"use client";

import { useEffect } from "react";
import { track } from "@/lib/track";

/** Conta a visita à oferta. Não desenha nada. */
export function OfferSeen() {
  useEffect(() => track("oferta_vista"), []);
  return null;
}
